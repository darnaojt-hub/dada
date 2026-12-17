# DAR Batangas Client Services

One web system for clients of the DAR Batangas office: client logbook, queue numbers, request tracking and the client satisfaction survey (CSM). Filipino first, with an English switch.

Needs Node.js 22.13 or newer. No other packages are installed. Data is kept in one SQLite file.

## Pages

| Page | Who uses it |
|---|---|
| `/` | Clients at home: register before a visit, file a request, check a request, answer the survey |
| `/checkin?k=...` | Clients at the entrance, opened by the printed QR code. Gives a queue number |
| `/kiosk?k=...` | Tablet or PC at the entrance |
| `/display` | TV or monitor in the waiting area. Shows numbers only, never names |
| `/staff` | Staff and administrators |

The `k` part is the office code. It is created on the first run and shown in **QR codes and screens**. Only someone with this code can get a number for today, so people at home cannot fill the queue.

## Deploy on Railway

1. New project, then deploy from this GitHub repository.
2. Add a **Volume** mounted at `/data`. Without it, all records are lost on every deploy.
3. Add the variable `DB_PATH` with the value `/data/clients.db`.
4. Generate a domain. The health check is `/healthz`.
5. Open `/staff` right away and create the administrator account. The first person to open it becomes the administrator.

## Before the first real use

1. **Settings > Services**: check which section handles each service, and enter the target working days from the office Citizen's Charter.
2. **Settings > Sections** and **Office**: check the section names, windows and signatories.
3. **Settings > Staff accounts**: add one account for each staff member.
4. **QR codes and screens**: print the posters, open the tablet page and the waiting area screen.
5. Compare the survey questions with the CSM form the office uses now. The text is in `lib/csm.js`.

## Settings (environment variables)

| Variable | Default | Use |
|---|---|---|
| `PORT` | 3000 | Set by Railway |
| `DB_PATH` | `./data/clients.db` | Where the records are saved |
| `APP_TZ` | `Asia/Manila` | Time zone |
| `PUBLIC_URL` | from the request | Set this if QR codes show the wrong address |
| `ADMIN_RESET_USERNAME`, `ADMIN_RESET_PASSWORD` | none | Forgot the administrator password: set both, restart, sign in, then delete both |

## How it works

- Queue numbers start again each day for each section, for example `L-001`. Senior citizens, PWD and pregnant clients are called first.
- At the end of the day, clients still waiting become "No show".
- A tracking number shows only the status, initials, service and notes meant for the client.
- Target dates count Monday to Friday. Holidays are not known to the system, so change the date on the request when needed.
- Satisfaction score: Agree and Strongly agree, divided by all answers except N/A. The overall score uses SQD1 to SQD8.

## Run and test on a computer

    npm start     # http://localhost:3000
    npm test

Never upload the `data` folder to GitHub. It holds the personal information of clients.

Fonts: Barlow and Barlow Condensed (SIL Open Font License). QR codes: qrcode-generator by Kazuhiko Arase (MIT License).
