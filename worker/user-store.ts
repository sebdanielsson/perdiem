import { DurableObject } from "cloudflare:workers";
import { addDays } from "../shared/dates.ts";
import {
  MAX_USER_BYTES,
  RECEIPT_WARNING_DAYS,
  receiptLimit,
  type Expense,
  type ExpenseInput,
  type FeedMode,
  type FeedStatus,
  type Identity,
  type Profile,
  type Receipt,
  type ReceiptCleanup,
  type ReceiptType,
  type Settings,
  type Status,
  type StorageUse,
  type Total,
  type Trip,
  type TripDetail,
  type TripInput,
  type TripSummary,
} from "../shared/model.ts";

const MIGRATIONS = [
  `
  CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    report_days INTEGER,
    report_from TEXT NOT NULL DEFAULT 'start'
  );
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
  CREATE TABLE feed (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    token_hash TEXT NOT NULL,
    mode TEXT NOT NULL,
    last_fetched_at INTEGER
  );
  CREATE TABLE trips (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    purpose TEXT NOT NULL,
    destination TEXT NOT NULL,
    lodging TEXT NOT NULL,
    notes TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    start_time TEXT,
    end_time TEXT,
    time_zone TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'not_reported',
    revision INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE expenses (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    amount INTEGER NOT NULL,
    vat INTEGER,
    currency TEXT NOT NULL,
    paid_by TEXT NOT NULL
  );
  CREATE INDEX expenses_by_trip ON expenses (trip_id);
  CREATE TABLE receipts (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
    expense_id TEXT REFERENCES expenses (id) ON DELETE SET NULL,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    uploaded INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX receipts_by_trip ON receipts (trip_id);
  CREATE INDEX receipts_by_expense ON receipts (expense_id);
  -- Files whose receipt is gone, until they are deleted from the bucket. A file that is still on
  -- its way there waits until its upload must have ended.
  CREATE TABLE doomed_files (key TEXT PRIMARY KEY, delete_at INTEGER NOT NULL);
  `,
  `
  ALTER TABLE profile ADD COLUMN first_name TEXT;
  ALTER TABLE profile ADD COLUMN picture BLOB;
  ALTER TABLE profile ADD COLUMN picture_type TEXT;
  `,
  `
  ALTER TABLE profile ADD COLUMN receipt_days INTEGER;
  ALTER TABLE trips ADD COLUMN receipts_kept_until TEXT;
  ALTER TABLE trips ADD COLUMN receipts_deleted_on TEXT;
  `,
];

const TRIP = `id, title, purpose, destination, lodging, notes, start_date AS startDate,
  end_date AS endDate, start_time AS startTime, end_time AS endTime, time_zone AS timeZone,
  status, revision, updated_at AS updatedAt, receipts_kept_until AS receiptsKeptUntil,
  receipts_deleted_on AS receiptsDeletedOn`;
const EXPENSE = `id, date, category, description, amount, vat, currency, paid_by AS paidBy`;
const RECEIPT = `id, expense_id AS expenseId, filename, content_type AS contentType, size`;

const MINUTE = 60_000;
const UPLOAD_LIMIT = 60 * MINUTE;
const CLEANUP_INTERVAL = 24 * 60 * MINUTE;

export interface Picture {
  data: ArrayBuffer;
  contentType: string;
}

export type NewReceipt = Pick<Receipt, "expenseId" | "filename" | "contentType" | "size">;
export type StartedUpload =
  | { ok: true; id: string; key: string }
  | { ok: false; reason: "not_found" | "quota" };

/** Everything one user has. Users never share an object, so there is no shared database. */
export class UserStore extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    void ctx.blockConcurrencyWhile(async () => this.migrate());
  }

  private migrate(): void {
    this.sql.exec("CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY)");
    const { version } = this.sql
      .exec<{ version: number }>("SELECT COALESCE(MAX(version), 0) AS version FROM migrations")
      .one();
    for (const [index, migration] of MIGRATIONS.entries()) {
      if (index < version) continue;
      this.ctx.storage.transactionSync(() => {
        this.sql.exec(migration);
        this.sql.exec("INSERT INTO migrations (version) VALUES (?)", index + 1);
      });
    }
  }

  // Sessions

  async signIn(
    identity: Identity,
    picture: Picture | null,
    tokenHash: string,
    expiresAt: number,
  ): Promise<void> {
    this.sql.exec(
      // The default is only for new users: it must not start deleting what others already have.
      `INSERT INTO profile (id, name, first_name, picture, picture_type, receipt_days)
       VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, first_name = excluded.first_name,
         picture = excluded.picture, picture_type = excluded.picture_type`,
      identity.name,
      identity.firstName,
      picture?.data ?? null,
      picture?.contentType ?? null,
      days(this.env.RECEIPT_DAYS_DEFAULT),
    );
    this.sql.exec("INSERT INTO sessions VALUES (?, ?)", tokenHash, expiresAt);
    await this.scheduleCleanup(CLEANUP_INTERVAL);
  }

  session(tokenHash: string): Profile | null {
    const [profile] = this.sql.exec<
      Omit<Profile, "hasPicture" | "maxReceiptDays"> & { hasPicture: number } & Record<
          string,
          SqlStorageValue
        >
    >(
      // Users from before the first name was stored have none until they sign in again.
      `SELECT name, COALESCE(first_name, name) AS firstName, picture IS NOT NULL AS hasPicture,
         report_days AS reportDays, report_from AS reportFrom, receipt_days AS receiptDays
       FROM profile
       WHERE EXISTS (SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?)`,
      tokenHash,
      Date.now(),
    );
    if (!profile) return null;
    const maxReceiptDays = days(this.env.RECEIPT_DAYS_MAX);
    return { ...profile, hasPicture: profile.hasPicture === 1, maxReceiptDays };
  }

  picture(): Picture | null {
    const [picture] = this.sql.exec<{ data: ArrayBuffer; contentType: string }>(
      `SELECT picture AS data, picture_type AS contentType FROM profile WHERE picture IS NOT NULL`,
    );
    return picture ?? null;
  }

  signOut(tokenHash: string): void {
    this.sql.exec("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
  }

  updateSettings({ reportDays, reportFrom }: Settings): void {
    this.sql.exec("UPDATE profile SET report_days = ?, report_from = ?", reportDays, reportFrom);
  }

  setReceiptDays(receiptDays: number | null): void {
    this.sql.exec("UPDATE profile SET receipt_days = ?", receiptDays);
    this.planReceiptCleanup();
  }

  // Trips

  listTrips(): TripSummary[] {
    const totals = Map.groupBy(
      this.sql.exec<{ tripId: string; currency: string; paidBy: Total["paidBy"]; amount: number }>(
        `SELECT trip_id AS tripId, currency, paid_by AS paidBy, SUM(amount) AS amount
         FROM expenses GROUP BY trip_id, currency, paid_by ORDER BY currency, paid_by`,
      ),
      (total) => total.tripId,
    );
    const receipts = new Map(
      this.sql
        .exec<{ tripId: string; count: number }>(
          `SELECT trip_id AS tripId, COUNT(*) AS count FROM receipts
           WHERE uploaded = 1 GROUP BY trip_id`,
        )
        .toArray()
        .map(({ tripId, count }) => [tripId, count]),
    );
    return this.trips().map((trip) => ({
      ...trip,
      totals: (totals.get(trip.id) ?? []).map(({ currency, paidBy, amount }) => ({
        currency,
        paidBy,
        amount,
      })),
      receiptCount: receipts.get(trip.id) ?? 0,
    }));
  }

  private trips(): Trip[] {
    return this.rows<Trip>(`SELECT ${TRIP} FROM trips ORDER BY start_date DESC, start_time DESC`);
  }

  getTrip(id: string): TripDetail | null {
    const [trip] = this.rows<Trip>(`SELECT ${TRIP} FROM trips WHERE id = ?`, id);
    if (!trip) return null;
    return {
      ...trip,
      expenses: this.rows<Expense>(
        `SELECT ${EXPENSE} FROM expenses WHERE trip_id = ? ORDER BY date, rowid`,
        id,
      ),
      receipts: this.rows<Receipt>(
        `SELECT ${RECEIPT} FROM receipts WHERE trip_id = ? AND uploaded = 1 ORDER BY created_at`,
        id,
      ),
    };
  }

  createTrip(input: TripInput): string {
    const id = crypto.randomUUID();
    this.sql.exec(
      `INSERT INTO trips (title, purpose, destination, lodging, notes, start_date, end_date,
         start_time, end_time, time_zone, updated_at, id, revision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      ...tripValues(input),
      id,
    );
    return id;
  }

  updateTrip(id: string, input: TripInput): boolean {
    const updated =
      this.sql
        .exec(
          `UPDATE trips SET title = ?, purpose = ?, destination = ?, lodging = ?, notes = ?,
           start_date = ?, end_date = ?, start_time = ?, end_time = ?, time_zone = ?,
           updated_at = ?, revision = revision + 1
         WHERE id = ? RETURNING id`,
          ...tripValues(input),
          id,
        )
        .toArray().length > 0;
    this.planReceiptCleanup();
    return updated;
  }

  setStatus(id: string, status: Status): boolean {
    const updated =
      this.sql
        .exec(
          `UPDATE trips SET status = ?, updated_at = ?, revision = revision + 1
           WHERE id = ? RETURNING id`,
          status,
          Date.now(),
          id,
        )
        .toArray().length > 0;
    this.planReceiptCleanup();
    return updated;
  }

  async deleteTrip(id: string): Promise<boolean> {
    const deleted = this.ctx.storage.transactionSync(() => {
      this.doom("trip_id", id);
      return this.sql.exec("DELETE FROM trips WHERE id = ? RETURNING id", id).toArray().length > 0;
    });
    await this.deleteDoomedFiles();
    return deleted;
  }

  // Expenses

  createExpense(tripId: string, input: ExpenseInput): string | null {
    if (!this.exists("trips", tripId)) return null;
    const id = crypto.randomUUID();
    this.sql.exec(
      `INSERT INTO expenses (date, category, description, amount, vat, currency, paid_by, id,
         trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...expenseValues(input),
      id,
      tripId,
    );
    return id;
  }

  updateExpense(tripId: string, id: string, input: ExpenseInput): boolean {
    return (
      this.sql
        .exec(
          `UPDATE expenses SET date = ?, category = ?, description = ?, amount = ?, vat = ?,
           currency = ?, paid_by = ? WHERE id = ? AND trip_id = ? RETURNING id`,
          ...expenseValues(input),
          id,
          tripId,
        )
        .toArray().length > 0
    );
  }

  /** Its receipts stay on the trip. */
  deleteExpense(tripId: string, id: string): boolean {
    return (
      this.sql
        .exec("DELETE FROM expenses WHERE id = ? AND trip_id = ? RETURNING id", id, tripId)
        .toArray().length > 0
    );
  }

  // Receipts. The file goes to the bucket between startUpload and finishUpload.

  async startUpload(tripId: string, receipt: NewReceipt): Promise<StartedUpload> {
    const { expenseId } = receipt;
    const known =
      expenseId === null
        ? this.exists("trips", tripId)
        : this.rows("SELECT 1 FROM expenses WHERE id = ? AND trip_id = ?", expenseId, tripId)
            .length > 0;
    if (!known) return { ok: false, reason: "not_found" };
    const { used, limit } = this.storageUse();
    if (used + receipt.size > limit) return { ok: false, reason: "quota" };
    const id = crypto.randomUUID();
    this.sql.exec(
      `INSERT INTO receipts (id, trip_id, expense_id, filename, content_type, size, uploaded,
         created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
      id,
      tripId,
      expenseId,
      receipt.filename,
      receipt.contentType,
      receipt.size,
      Date.now(),
    );
    // Gives the new receipt the full warning too.
    this.sql.exec("UPDATE trips SET receipts_kept_until = NULL WHERE id = ?", tripId);
    this.planReceiptCleanup();
    await this.scheduleCleanup(UPLOAD_LIMIT);
    return { ok: true, id, key: this.key(id) };
  }

  storageUse(): StorageUse {
    const { used } = this.sql
      .exec<{ used: number }>("SELECT COALESCE(SUM(size), 0) AS used FROM receipts")
      .one();
    return { used, limit: MAX_USER_BYTES };
  }

  /** False if the receipt was deleted during the upload, which also deletes the file. */
  async finishUpload(id: string): Promise<boolean> {
    const finished =
      this.sql.exec("UPDATE receipts SET uploaded = 1 WHERE id = ? RETURNING id", id).toArray()
        .length > 0;
    if (!finished) {
      this.sql.exec("INSERT OR REPLACE INTO doomed_files VALUES (?, 0)", this.key(id));
      await this.deleteDoomedFiles();
    }
    return finished;
  }

  getReceipt(
    tripId: string,
    id: string,
  ): { key: string; filename: string; contentType: ReceiptType } | null {
    const [receipt] = this.rows<Receipt>(
      `SELECT ${RECEIPT} FROM receipts WHERE id = ? AND trip_id = ? AND uploaded = 1`,
      id,
      tripId,
    );
    if (!receipt) return null;
    return { key: this.key(id), filename: receipt.filename, contentType: receipt.contentType };
  }

  async deleteReceipt(tripId: string, id: string): Promise<boolean> {
    if (this.getReceipt(tripId, id) === null) return false;
    this.ctx.storage.transactionSync(() => {
      this.doom("id", id);
      this.sql.exec("DELETE FROM receipts WHERE id = ?", id);
      this.planReceiptCleanup();
    });
    await this.deleteDoomedFiles();
    return true;
  }

  // Calendar feed

  feedStatus(): FeedStatus {
    const [feed] = this.rows<{ mode: FeedMode; lastFetchedAt: number | null }>(
      "SELECT mode, last_fetched_at AS lastFetchedAt FROM feed",
    );
    return feed
      ? { enabled: true, ...feed }
      : { enabled: false, mode: "full", lastFetchedAt: null };
  }

  /** Replaces the previous link, if any, which stops working. */
  enableFeed(tokenHash: string, mode: FeedMode): void {
    this.sql.exec("INSERT OR REPLACE INTO feed VALUES (1, ?, ?, NULL)", tokenHash, mode);
  }

  /** False if the feed is off. */
  setFeedMode(mode: FeedMode): boolean {
    const changed = this.rows("UPDATE feed SET mode = ? RETURNING 1", mode).length > 0;
    if (!changed) return false;
    // Every event reads differently now, and calendars look for a new revision.
    this.sql.exec("UPDATE trips SET revision = revision + 1, updated_at = ?", Date.now());
    return true;
  }

  disableFeed(): void {
    this.sql.exec("DELETE FROM feed");
  }

  readFeed(tokenHash: string): { mode: FeedMode; trips: Trip[] } | null {
    const [feed] = this.rows<{ mode: FeedMode }>(
      "UPDATE feed SET last_fetched_at = ? WHERE token_hash = ? RETURNING mode",
      Date.now(),
      tokenHash,
    );
    return feed ? { mode: feed.mode, trips: this.trips() } : null;
  }

  // Cleanup

  override async alarm(): Promise<void> {
    const now = Date.now();
    this.sql.exec("DELETE FROM sessions WHERE expires_at <= ?", now);
    this.ctx.storage.transactionSync(() => {
      const stale = "uploaded = 0 AND created_at <= ?";
      this.sql.exec(
        `INSERT OR IGNORE INTO doomed_files SELECT ? || id, 0 FROM receipts WHERE ${stale}`,
        this.key(""),
        now - UPLOAD_LIMIT,
      );
      this.sql.exec(`DELETE FROM receipts WHERE ${stale}`, now - UPLOAD_LIMIT);
      this.planReceiptCleanup();
      this.deleteOldReceipts();
    });
    await this.deleteDoomedFiles();
    const uploading =
      this.rows(
        "SELECT 1 FROM receipts WHERE uploaded = 0 UNION ALL SELECT 1 FROM doomed_files LIMIT 1",
      ).length > 0;
    if (uploading) await this.scheduleCleanup(UPLOAD_LIMIT);
    // Also for users who no longer sign in, whose receipts still have to go in time.
    else if (
      this.rows("SELECT 1 FROM sessions UNION ALL SELECT 1 FROM receipts LIMIT 1").length > 0
    ) {
      await this.scheduleCleanup(CLEANUP_INTERVAL);
    }
  }

  /**
   * Decides when the receipts of each trip are deleted. A trip can pass the limit all at once, by
   * being paid out late or when the limit changes, so the date is what guarantees the warning.
   */
  private planReceiptCleanup(): void {
    const [profile] = this.rows<{ receiptDays: number | null }>(
      "SELECT receipt_days AS receiptDays FROM profile",
    );
    const cleanup: ReceiptCleanup = {
      receiptDays: profile?.receiptDays ?? null,
      maxReceiptDays: days(this.env.RECEIPT_DAYS_MAX),
    };
    const limit = receiptLimit(cleanup);
    if (limit === null) {
      this.sql.exec(
        "UPDATE trips SET receipts_kept_until = NULL WHERE receipts_kept_until IS NOT NULL",
      );
      return;
    }
    // Only writes what changes: the free plan counts written rows.
    this.sql.exec(
      `WITH plan AS (
         SELECT id, CASE
           WHEN status = 'paid_out' AND date(end_date, ?1) <= ?2
             AND EXISTS (SELECT 1 FROM receipts WHERE trip_id = trips.id)
           THEN MAX(date(end_date, ?1), COALESCE(receipts_kept_until, ?2))
         END AS kept_until FROM trips
       )
       UPDATE trips SET receipts_kept_until = plan.kept_until FROM plan
       WHERE plan.id = trips.id AND plan.kept_until IS NOT trips.receipts_kept_until`,
      `+${limit} days`,
      addDays(utcToday(), RECEIPT_WARNING_DAYS),
    );
  }

  /** Waits until the date has passed: as it begins, the warning can still be hours short. */
  private deleteOldReceipts(): void {
    const today = utcToday();
    const due = this.rows<{ id: string }>(
      "SELECT id FROM trips WHERE receipts_kept_until < ?",
      today,
    );
    for (const { id } of due) {
      this.doom("trip_id", id);
      this.sql.exec("DELETE FROM receipts WHERE trip_id = ?", id);
      this.sql.exec(
        "UPDATE trips SET receipts_kept_until = NULL, receipts_deleted_on = ? WHERE id = ?",
        today,
        id,
      );
    }
  }

  private async scheduleCleanup(delay: number): Promise<void> {
    const at = Date.now() + delay;
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > at) await this.ctx.storage.setAlarm(at);
  }

  private doom(column: "id" | "trip_id", value: string): void {
    this.sql.exec(
      `INSERT OR IGNORE INTO doomed_files
       SELECT ? || id, IIF(uploaded = 1, 0, created_at + ?) FROM receipts WHERE ${column} = ?`,
      this.key(""),
      UPLOAD_LIMIT,
      value,
    );
  }

  private async deleteDoomedFiles(): Promise<void> {
    // The bucket deletes at most 1,000 files at a time, and a query binds at most 100 values.
    for (;;) {
      const keys = this.rows<{ key: string }>(
        "SELECT key FROM doomed_files WHERE delete_at <= ? LIMIT 100",
        Date.now(),
      ).map(({ key }) => key);
      if (keys.length === 0) return;
      try {
        await this.env.RECEIPTS.delete(keys);
      } catch (error) {
        console.error("Deleting receipt files failed; trying again later", error);
        await this.scheduleCleanup(MINUTE);
        return;
      }
      this.sql.exec(
        `DELETE FROM doomed_files WHERE key IN (${keys.map(() => "?").join(", ")})`,
        ...keys,
      );
    }
  }

  private key(receiptId: string): string {
    return `${this.ctx.id.toString()}/${receiptId}`;
  }

  private exists(table: "trips", id: string): boolean {
    return this.rows(`SELECT 1 FROM ${table} WHERE id = ?`, id).length > 0;
  }

  // The columns of each query match its type; SQLite cannot check that for us.
  private rows<T extends object>(query: string, ...values: SqlStorageValue[]): T[] {
    return this.sql.exec(query, ...values).toArray() as T[];
  }
}

const utcToday = () => new Date().toISOString().slice(0, 10);

/** Reads a number of days from the configuration, where empty means none. */
const days = (setting: string): number | null => (setting ? Number(setting) : null);

function tripValues(trip: TripInput): SqlStorageValue[] {
  return [
    trip.title,
    trip.purpose,
    trip.destination,
    trip.lodging,
    trip.notes,
    trip.startDate,
    trip.endDate,
    trip.startTime,
    trip.endTime,
    trip.timeZone,
    Date.now(),
  ];
}

function expenseValues(expense: ExpenseInput): SqlStorageValue[] {
  return [
    expense.date,
    expense.category,
    expense.description,
    expense.amount,
    expense.vat,
    expense.currency,
    expense.paidBy,
  ];
}
