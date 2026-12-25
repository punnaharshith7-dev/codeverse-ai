# CODEVERSE 5.1 • Gmail SMTP on localhost

One Gmail or Google Workspace account sends transactional messages for the app. Users register with their own email address and a separate Codeverse password. The Google App Password belongs only in the server configuration. Google, Microsoft and GitHub sign-in buttons require their own OAuth client keys.

## Windows and Docker Desktop

1. Extract the project. If upgrading, stop your existing stack with `docker compose down` from its original folder. Keep the PostgreSQL volume and copy your existing root `.env` into the new folder containing `compose.yaml`. Keep `POSTGRES_PASSWORD` and `APP_SECRET` unchanged. Preserve a backup of your project and data.
2. Choose a Gmail sender you control. Enable [Google 2-Step Verification](https://myaccount.google.com/security), then create an [App Password](https://myaccount.google.com/apppasswords) named Codeverse. If the option is missing, review [Google's eligibility guidance](https://support.google.com/accounts/answer/185833). Some managed accounts cannot use this feature.
3. Start Docker Desktop with Linux containers. Double-click `Setup-Gmail.cmd` from the extracted folder. Enter the sender address and paste the 16-character App Password into the hidden prompt. Press Enter. Spaces between groups are removed automatically.
4. The helper stores settings in the local `.env`. It creates a database password and app secret for a fresh installation, builds the stack, then checks SMTP authentication without sending a message. Keep `.env` private and out of Git. A successful check confirms a connection and login. It cannot confirm inbox delivery.
5. Open [Create account](http://localhost:3000/#register). Enter a name, a mailbox you can read and a new password with 10–128 characters. Use the latest six-digit email code in the same browser. After signing out, try [password login](http://localhost:3000/#login) or [email login](http://localhost:3000/#code). Password recovery is at [Forgot password](http://localhost:3000/#forgot).

Use the full localhost app for authentication. The offline HTML contains only a demonstration. When an account already exists, another signup request emails a reminder. Use login or password recovery instead. Unknown email addresses receive no recovery or login code.

## Other setups

From the root, run `python setup_gmail.py` with Python 3.12 or edit the six SMTP entries in `.env` manually. Keep the other entries intact. Use one occurrence of each setting.

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURITY=starttls
SMTP_USER=your.sender@gmail.com
SMTP_PASSWORD=replace_with_google_app_password
SMTP_FROM=Codeverse <your.sender@gmail.com>
```

Use your own sender in both places. Alternatively use port 465 with `SMTP_SECURITY=ssl` for implicit TLS. Keep `APP_ORIGIN=http://localhost:3000` and `COOKIE_SECURE=false` for local HTTP. For a public deployment, follow [deployment guidance](DEPLOYMENT.md).

Run these commands from the project root for Docker.

```sh
docker compose up -d --build --wait web
docker compose exec -T api python -m app.mail
```

Without Docker, restart the API using the [local development instructions](../README.md#local-development-without-docker). In the activated API environment under `api`, use this check.

```sh
python -c "import dotenv, runpy; dotenv.load_dotenv('../.env', override=True); runpy.run_module('app.mail',run_name='__main__')"
```

## If a request fails

| Symptom | Check |
| --- | --- |
| Form displays a validation message | Complete all required fields. A Codeverse password has at least 10 characters. The Google App Password is only for the server. |
| Controls still move or refuse clicks | Make sure you rebuilt the web service from this folder. Hard refresh with Ctrl + Shift + R. Check [API health](http://localhost:3000/api/health). |
| Local test inbox only | Your running API still uses Mailpit. Recreate it from the folder containing your updated configuration. |
| Email service unavailable | Run the SMTP check above and inspect `docker compose logs --tail 50 api` locally. If credentials were rejected, check the full sender address, App Password and 2-Step Verification. Google revokes App Passwords after an account password change. |
| Accepted but no email | Check spam, filters and the destination address. Try **Resend** after 60 seconds. Gmail may delay or reject delivery. |
| No matching request | Keep cookies enabled. Use one host and one browser profile throughout. Requesting another code in a different tab changes the active challenge. |
| API startup or database authentication fails after upgrade | Restore the original database password from the previous installation. The named database volume retains it. |
| Google button needs OAuth keys | Gmail SMTP only delivers mail. See [OAuth instructions](V3.md#social-sign-in) or use the password and email tabs. |

A code lasts ten minutes and allows five attempts. Registration completes after verification. The pending page survives refresh in the same browser. If an SMTP send fails, the app removes that attempt and leaves an earlier usable code intact. Delivery of activity and security notifications still runs in the background.

For local test accounts, use the separate Mailpit configuration in `.env.example`. Run automated browser tests only on the disposable Mailpit stack. Keep Gmail credentials out of test runs.
