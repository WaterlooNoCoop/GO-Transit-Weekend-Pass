https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/

http://localhost:3000

If you get caught, submit an issue and explain what needs to be improved.  
Seems like the weekend pass has colors purple or brown, maybe it's randomized.

## Sending the ticket email

The site now collects the ticket type, trip stations and recipient email, then sends a receipt-style email from `waterloonocoop@gmail.com`. The **View** button in the email deep-links straight to the ticket preview page (no entry form).

### 1. Gmail app password (one-time)

Gmail SMTP requires an app password instead of the normal Google password:

1. Sign in to Google as `waterloonocoop@gmail.com`.
2. Go to https://myaccount.google.com/security and turn on **2-Step Verification** if it is not already on.
3. Open https://myaccount.google.com/apppasswords (or **Security** → **2-Step Verification** → **App passwords** at the bottom).
4. Name it something like `GO Transit demo` and click **Create**. Copy the 16-character password.
5. Edit the `.env` file in this project folder:

   ```env
   GMAIL_USER=waterloonocoop@gmail.com
   GMAIL_APP_PASSWORD=your-16-character-app-password
   ```

   `.env` is gitignored, so the password will not be committed. You can also set these as normal environment variables on a host.

### 2. Run the site

```bash
npm install
npm start
```

Open http://localhost:3000, choose a ticket, enter the stations and your email, and press **Send ticket**. Check your inbox (and spam folder) — the View button opens the ticket page with the trip details already filled in.

### Optional settings

| Variable | Purpose |
| --- | --- |
| `PORT` | Local server port (default `3000`). |
| `HOST` | Interface to bind (default `0.0.0.0`, suitable for local use and hosting). |
| `PUBLIC_BASE_URL` | URL the email's **View** button opens. Defaults to the server's own URL. Set this to `https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/` if you send from a local server but want the email to open the deployed site. |
| `CORS_ORIGIN` | Only needed if the page is hosted separately (e.g. GitHub Pages) and the email API runs on another host. Set it to the page's origin, e.g. `https://waterloonocoop.github.io`, and change the `ticket-api` meta tag in `index.html` to the backend URL. |

Gmail SMTP settings used: `smtp.gmail.com`, port `465`, SSL. They can be overridden with `SMTP_HOST`, `SMTP_PORT` and `SMTP_SECURE`.

## Put it online so it works on a phone

The email has to be sent by a running server, so deploy this project to a Node host such as Render. Render serves the website and the email API together, so nobody needs to launch anything locally.

### Render blocks Gmail SMTP: send through a Google Apps Script web app

Render drops outbound SMTP connections, so the server uses a small Google Apps Script web app to send mail over HTTPS as `waterloonocoop@gmail.com`. The SMTP path still works locally.

1. While signed in as `waterloonocoop@gmail.com`, open https://script.google.com and create a **New project**.
2. Replace its code with the contents of `apps-script.gs` from this repository.
3. Optional: in that script, replace `REPLACE_WITH_YOUR_SECRET` with a random string.
4. Click **Deploy → New deployment → Web app** and set:
   - **Execute as:** Me
   - **Who has access:** Anyone
   Then click **Deploy** and authorize the script. Copy the Web app URL (it ends in `/exec`).
5. In Render → your service → **Environment**, add:
   - `APPS_SCRIPT_URL` = the Web app URL from step 4
   - `APPS_SCRIPT_SECRET` = the same secret string, if you set one in step 3
   - `GMAIL_USER` = `waterloonocoop@gmail.com`
   - `GMAIL_APP_PASSWORD` = only needed for local SMTP; it can be removed on Render
   Save the changes so Render redeploys.
6. Open the Render URL (for example `https://waterloonocoop-go-pass.onrender.com`) on your phone. Enter the trip and email, and the **View** button in the email opens that same page directly on the ticket.

The free Render service sleeps after inactivity, so the first visit can take 30–60 seconds to wake up. Google Apps Script has a daily Gmail sending quota, and the server also has a small per-visitor rate limit.

### Using the GitHub Pages frontend instead

1. Deploy the backend to Render and set:
   - `APPS_SCRIPT_URL` (and optional `APPS_SCRIPT_SECRET`)
   - `CORS_ORIGIN` = `https://waterloonocoop.github.io`
   - `PUBLIC_BASE_URL` = `https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/`
2. In `index.html`, change the `ticket-api` meta tag to your Render endpoint:
   `<meta name="ticket-api" content="https://waterloonocoop-go-pass.onrender.com/api/send-ticket">`
3. Push the updated files to GitHub so GitHub Pages gets the new frontend. Then open `https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/` on your phone.

### Optional server settings

| Variable | Purpose |
| --- | --- |
| `PORT` | Server port (the host usually sets this automatically; default `3000`). |
| `HOST` | Interface to bind (default `0.0.0.0`). |
| `PUBLIC_BASE_URL` | URL the email's **View** button opens. Defaults to the server's own URL. |
| `CORS_ORIGIN` | Only needed if the page is hosted separately from the email API. |
| `APPS_SCRIPT_URL` | Google Apps Script Web app URL used to send email over HTTPS. |
| `APPS_SCRIPT_SECRET` | Optional shared secret checked by `apps-script.gs`. |
| `GMAIL_USER` | Gmail account used for local SMTP sending (default `waterloonocoop@gmail.com`). |
| `GMAIL_APP_PASSWORD` | Gmail app password, needed only when not using `APPS_SCRIPT_URL`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Override the local SMTP settings (`smtp.gmail.com`, `465`, SSL by default). |
