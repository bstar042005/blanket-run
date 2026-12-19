# 🧣 Blanket Run

Live demo: https://blanket-run-s1n0yn.amplify.app

Blanket Run helps a volunteer group turn a pile of donated blankets and jackets into useful deliveries. Collection points list what they have, nearby shelters post what they need, and volunteers claim a pickup and deliver it. The hard part is keeping stock accurate when two volunteers try to claim the same bundle, or when a shelter changes or cancels a request mid-route. Blanket Run solves this with an atomic database write, so a bundle can only ever be claimed once.

Built for the WeMakeDevs x AWS winter hackathon (17 to 20 December 2026), problem statement "Blanket Run".

## Who it is for

| Role | What they do |
|---|---|
| **Donors** | Browse nearby collection points (or add a custom location), submit winter donations, and track status |
| **Volunteers** | View automatic donation-to-shelter matches, claim pickups safely, track `claimed → picked_up → delivered`, and view routes on a Leaflet map |
| **Shelters** | Post, edit, and cancel requests with urgency levels and live fulfillment tracking |

Quick access to the original `#bundles` and `#requests` screens is also preserved in the top navigation bar.

## Screenshots

| Home | Bundles | Shelter requests |
|---|---|---|
| ![Home](docs/screenshots/home.png) | ![Bundles](docs/screenshots/bundles.png) | ![Requests](docs/screenshots/requests.png) |

## Features

- **Landing Page & Storytelling:** Hero section with live impact counters, 4-step *How It Works* flow, 4 storytelling cards, and role-specific registration cards
- **Role-Based Authentication:** Sign up and log in as Donor, Volunteer, or Shelter (`PBKDF2-SHA256` password hashing + HMAC-SHA256 JWT tokens)
- **Donor Dashboard:** City-filtered collection points, *Other Location* support, donation submission (`Blanket`, `Jacket`, `Sweater`, `Other`), and donation history
- **Shelter Dashboard:** Create/edit/cancel requests with urgency (`Low`, `Medium`, `High`), required-by date, and live `available / claimed / remaining` tracking
- **Volunteer Dashboard & Matching:** Automatic matching by item type, quantity, city, distance, and urgency, with atomic pickup claims (`HTTP 409` on duplicate claim), `picked_up` / `delivered` lifecycle, notifications, and an interactive **Leaflet + OpenStreetMap** route map
- **Auto-Refresh:** Active views refresh every 5 seconds without interrupting typing or form edits

## Architecture

```mermaid
flowchart LR
    U["Browser<br/>(phone or laptop)"]
    AMP["AWS Amplify<br/>static website<br/>HTML, CSS, JS"]
    API["Amazon API Gateway<br/>HTTP API"]
    LS["AWS Lambda<br/>shelters.handler"]
    LB["AWS Lambda<br/>bundles.handler"]
    TR[("DynamoDB<br/>RequestsTable")]
    TB[("DynamoDB<br/>BundlesTable")]

    U -- "1. loads the page" --> AMP
    U -- "2. fetch JSON" --> API
    API -- "/requests" --> LS
    API -- "/bundles" --> LB
    LS --> TR
    LB --> TB
```

1. The browser loads the static site from Amplify.
2. The page calls the API Gateway HTTP API with `fetch`.
3. API Gateway routes `/requests` to the shelters Lambda and `/bundles` to the bundles Lambda.
4. Each Lambda reads and writes its own DynamoDB table.

The whole backend is defined in `backend/template.yaml` (AWS SAM / CloudFormation), so it can be recreated with two commands.

## How double claims are prevented

Two volunteers can tap **Claim** on the same bundle at the same moment. A normal "read the status, then write it" approach would let both succeed. Instead, the claim is one DynamoDB `update_item` call with a `ConditionExpression`. DynamoDB checks the condition and writes the change as a single atomic step:

```python
table.update_item(
    Key={"id": bundle_id},
    UpdateExpression="SET #s = :new, claimedBy = :name",
    ConditionExpression="#s = :old",            # only if still "available"
    ExpressionAttributeNames={"#s": "status"},
    ExpressionAttributeValues={":new": "claimed", ":old": "available", ":name": name},
    ReturnValues="ALL_NEW",
)
```

If the bundle is no longer `available`, DynamoDB raises `ConditionalCheckFailedException` and the API returns **HTTP 409** with the message "Sorry, this bundle is not available". The first volunteer wins, and the second sees the message and a refreshed list.

"Mark delivered" uses the same pattern with the condition `#s = :old AND claimedBy = :name`, so only the volunteer who claimed a bundle can deliver it. Cancelling a request uses `attribute_exists(id)` and returns 404 if it is already gone.

## API

Base URL: the `ApiUrl` output of the deployed stack. All responses are JSON.

| Method and path | Purpose | Errors |
|---|---|---|
| `GET /bundles` | List bundles | none |
| `POST /bundles` | Add a bundle `{point, item, qty, ...}` | 400 invalid input |
| `POST /bundles/{id}/claim` | Claim `{name}`, optional `{requestId, shelter, volunteerId}` | 400 no name, **409** not available |
| `POST /bundles/{id}/pickup` | Mark picked up `{name}` | 400 no name, 409 not claimed or wrong volunteer |
| `POST /bundles/{id}/deliver` | Mark delivered `{name}` | 400 no name, 409 not claimed or wrong volunteer |
| `GET /requests` | List shelter requests | none |
| `POST /requests` | Add/update a request `{shelter, item, qty, urgency?, requiredBy?, location?}` | 400 invalid input |
| `DELETE /requests/{id}` | Cancel a request | 404 already gone |
| `POST /auth/signup` | Register Donor, Volunteer, or Shelter | 400 validation, 409 duplicate email |
| `POST /auth/login` | Log in and receive JWT token | 401 invalid credentials |
| `GET /auth/me` | Fetch current user profile | 401 unauthorized |
| `POST /auth/profile` | Update user profile | 401 unauthorized |
| `GET /collection-points` | List collection points (optional `?city=`) | none |
| `POST /collection-points` | Add a collection point | 400 invalid input |
| `GET /matches` | Ranked donation-to-shelter matches | none |

## Project structure

```
blanket-run/
  backend/
    template.yaml          AWS SAM template (API, Lambdas, DynamoDB tables)
    samconfig.toml         deploy settings
    src/
      common.py            shared helpers and validation
      auth.py              /auth/* signup, login, profile, JWT
      collection_points.py /collection-points handler
      shelters.py          /requests handler + claim warnings
      bundles.py           /bundles handler + atomic claim/pickup/deliver
      matching.py          /matches ranking engine
      release_expired.py   scheduled stale-claim release
  frontend/
    index.html             page shell, Leaflet, Lucide icons, scripts
    style.css              NGO community relief design system
    config.js              backend API Gateway URL
    app.js                 router, auto-refresh, legacy #bundles & #requests
    js/
      api.js               API client, session, matching, notifications
      landing.js           navbar, hero, how-it-works, storytelling, footer
      auth.js              signup, login, profile, dashboard shell
      donor.js             Donor dashboard & collection points
      shelter.js           Shelter dashboard & request management
      volunteer.js         Volunteer matching, pickups, & Leaflet map
    public/images/         local NGO photography assets
  docs/screenshots/        images used in this README
```

## Run it locally

You only need Python and a browser. The local site talks to the real backend on AWS, so no AWS account is needed to work on the screens.

```powershell
cd frontend
python -m http.server 8000
```

Open http://localhost:8000/index.html#bundles.

Open the site from `localhost`. Opening `index.html` straight from the folder shows "Failed to fetch". Data is shared with everyone using the same backend, so use obvious test names.

## Deploy your own copy

**Requirements:** an AWS account, the AWS CLI logged in, AWS SAM CLI, and Python.

### 1. Backend (API Gateway, Lambda, DynamoDB)

```powershell
cd backend
sam build
sam deploy --guided     # first time only; later just: sam deploy
```

Choose region `ap-south-1` (or your own) and accept the defaults. When it finishes, copy the `ApiUrl` value from the outputs.

### 2. Point the frontend at your API

Edit `frontend/config.js`:

```javascript
const API = "https://YOUR-API-ID.execute-api.YOUR-REGION.amazonaws.com";
```

### 3. Frontend (Amplify)

Make a zip of the site files:

```powershell
Compress-Archive -Path frontend\* -DestinationPath $HOME\Desktop\blanket-run-site.zip -Force
```

In the AWS Console, open **Amplify**, create an app with **Deploy without Git** (zip upload), and upload the zip. Wait for the deployment to show **Succeeded**, then open the app URL.

Pushing to GitHub does not update the live site, because the zip upload is not connected to Git. After every frontend change, upload a new zip. After every backend change, run `sam build` and `sam deploy`.

## AWS services used, and why

| Service | Why |
|---|---|
| **AWS Amplify** | Hosts the static website with HTTPS and no servers to manage |
| **Amazon API Gateway (HTTP API)** | Public REST-style entry point, with CORS, routing to the right Lambda |
| **AWS Lambda** | Runs the Python business logic (claim, deliver, validation) only when called |
| **Amazon DynamoDB** | Stores bundles and requests. Its conditional writes make double claims impossible |
| **AWS SAM / CloudFormation** | Defines the whole backend as code, so it deploys with two commands |
| **AWS IAM** | Each Lambda can only touch its own table |

Everything is serverless and on-demand, so it costs almost nothing when idle.

## Known limitations

- No login. Identity is the name a volunteer types, and anyone can call the API.
- Requests and bundles are matched by item name in the browser, not enforced by the backend.
- `GET` endpoints use a full table `scan`, which is fine at demo size but not for large data.
- Bundles cannot be deleted from the app.

## AI tools used

Parts of this project were written with the help of AI coding assistants, as the hackathon rules require us to disclose:

- **Claude** (Anthropic)
- **ChatGPT** (OpenAI)

The team reviewed, tested and deployed all code.

## Credits and licences

Nothing is copied from templates or third-party code. The app uses:

| Component | Licence |
|---|---|
| Python `boto3` and `botocore` (AWS SDK, provided by the Lambda runtime) | Apache 2.0 |
| AWS SAM CLI | Apache 2.0 |
| System fonts and the 🧣 emoji (no font files shipped) | n/a |
| Google Maps search links (plain URL, no API key, no Maps code) | n/a |

This project is released under the MIT licence (see `LICENSE`).

## Team

Built by `bstar042005` and `reocodes-51`.