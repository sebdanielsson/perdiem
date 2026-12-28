# Run it on your own server

perdiem runs on [workerd](https://github.com/cloudflare/workerd), the open-source runtime behind Cloudflare Workers. The code is the same as on Cloudflare.

workerd calls its R2 and static file support experimental. Keep backups, and test an upgrade before you rely on it.

## Start it

[Register the app with your provider](deploy.md#1-register-the-app-with-your-provider), and put the settings from [step 3](deploy.md#3-deploy) in `.env.production`. Then:

```sh
docker build -t perdiem .
docker run -d --name perdiem --restart unless-stopped \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --env-file .env.production \
  -v perdiem-data:/data \
  -p 127.0.0.1:8787:8787 \
  perdiem
```

Put a reverse proxy with HTTPS in front of port 8787. perdiem sets its cookies as secure when `APP_URL` starts with `https:`. Let the proxy accept request bodies of at least 15 MB, the largest receipt: nginx stops at 1 MB unless you set `client_max_body_size 16m`. Leave paths under `/cal/` out of the proxy's access log: a calendar link is a password, and the path contains it.

[Receipt limits](deploy.md#limit-how-long-receipts-are-kept) are set when you build the image: `docker build --build-arg PERDIEM_RECEIPT_DAYS_MAX=730 -t perdiem .`

## Back up

Everything is in the `perdiem-data` volume: the databases and the receipts. Stop the container before you copy it, so that the files belong together.

## Run several instances

workerd can run as a cluster on an S3 bucket, where another instance takes over when one stops. See [its Kubernetes sample](https://github.com/cloudflare/workerd/tree/main/samples/kubernetes). perdiem has not been tested that way.
