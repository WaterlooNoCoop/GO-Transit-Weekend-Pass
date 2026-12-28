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

The email has to be sent by a running server, so deploy this project to a Node host (for example Render) instead of using GitHub Pages alone. The same server then serves the website and the email API, so nobody needs to launch anything locally.

### Option A: use the Render URL on your phone (simplest)

1. Push this project to a GitHub repository.
2. In Render, create a **New Web Service** from that repository (or use **New → Blueprint**, which reads `render.yaml`).
   - Runtime: Node
   - Build command: `npm ci`
   - Start command: `npm start`
   - Instance type: Free
3. Add these environment variables in Render:
   - `GMAIL_USER` = `waterloonocoop@gmail.com`
   - `GMAIL_APP_PASSWORD` = your 16-character Gmail app password
4. Deploy, then open the Render URL (for example `https://your-service.onrender.com`) on your phone. Enter the trip and email, and the **View** button in the email opens that same page directly on the ticket.

The free Render service sleeps after inactivity, so the first visit can take 30–60 seconds to wake up.

### Option B: keep the GitHub Pages URL

1. Deploy the backend to Render as above, and set:
   - `CORS_ORIGIN` = `https://waterloonocoop.github.io`
   - `PUBLIC_BASE_URL` = `https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/`
2. In `index.html`, change the `ticket-api` meta tag to your Render endpoint:
   `<meta name="ticket-api" content="https://your-service.onrender.com/api/send-ticket">`
3. Push the updated files to GitHub so GitHub Pages gets the new frontend. Then open `https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/` on your phone.

Gmail limits how many messages can be sent per day through a personal account (roughly 500), and the server also has a small per-visitor rate limit.
