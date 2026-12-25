# change Rempit-mcp to your mcp name, this is example only


Self-hosted, \$0–\$5/month social media post scheduler (**Buffer clone**) with a **Web Dashboard** and an **MCP Server** so **Claude Code** can schedule posts to **Facebook Pages**, **Instagram**, **Threads**, and **TikTok**.

---

## Beginner Step-by-Step Setup
## Change rempit-mcp to yourprojectname-mcp
### Step 1: Create Your Firebase Project

1. Open [Firebase Console](https://console.firebase.google.com/) and sign in with your Google account.
2. Click **Create a project** (or **Add project**):
   - **Project name:** type `rempit-mcp` (your **Project ID** is `rempit-mcp`).
   - **Google Analytics:** toggle **OFF** (not needed), then click **Create project** -> **Continue**.
3. **Upgrade to Blaze Plan** (required for Cloud Functions & Cron, stays **\$0/month** under free limits):
   - In the bottom-left corner, click **Spark** (next to your project name) -> click **Upgrade** -> choose **Blaze (Pay as you go)** -> add a billing account.
   - Set a **\$1 budget alert** so you get notified if anything unexpected happens.
4. **Enable Google Sign-In:**
   - Left sidebar: **Build** -> **Authentication** -> **Get started**.
   - Click **Sign-in method** tab -> click **Google** -> toggle **Enable** -> pick your **Project support email** -> **Save**.
5. **Create Firestore Database:**
   - Left sidebar: **Build** -> **Firestore Database** -> **Create database**.
   - **Location:** choose `asia-southeast1` (Singapore) -> **Next**.
   - Choose **Start in production mode** -> **Create**.
6. **Get Your Web App Config (for `web/.env.local`):**
   - Top-left: click the **Gear icon** next to *Project Overview* -> **Project settings**.
   - Scroll down to **Your apps** -> click the **`</>` (Web)** icon.
   - **App nickname:** type `rempit-mcp-web` -> click **Register app**.
   - Copy these 3 values from the snippet shown:
     - `apiKey` -> `VITE_FIREBASE_API_KEY`
     - `authDomain` -> `VITE_FIREBASE_AUTH_DOMAIN`
     - `projectId` -> `VITE_FIREBASE_PROJECT_ID`
7. **Link this folder to your Firebase project** (run in PowerShell inside `d:\Rempit-mcp`):
   ```powershell
   npm install -g firebase-tools
   firebase login
   firebase use --add
   ```
   - Select your `rempit-mcp` project from the list and type `default` when asked for an alias.

---

### Step 2: Create Your Cloudflare R2 Bucket (Media Storage)

1. Open [Cloudflare Dashboard](https://dash.cloudflare.com/) and sign in.
2. Left sidebar: **R2 Object Storage** -> click **Create bucket**.
   - **Bucket name:** type `rempit-mcp-media`
   - **Location:** Automatic -> click **Create bucket**.
3. **Connect a Custom Domain** (required by TikTok & Meta to pull images/videos):
   - Open your `rempit-mcp-media` bucket -> click the **Settings** tab.
   - Under **Custom Domains**, click **Connect Domain** -> enter `media.rempitartwork.com` -> **Continue** -> **Connect Domain**.
   - Your `R2_PUBLIC_BASE_URL` will be `https://media.rempitartwork.com`.
4. **Set Bucket CORS Policy** (allows your browser to upload directly to R2):
   - Still in the **Settings** tab, scroll to **CORS Policy** -> click **Add CORS policy** and paste:
   ```json
   [
     {
       "AllowedOrigins": [
         "http://localhost:5173",
         "https://*.pages.dev"
       ],
       "AllowedMethods": ["PUT", "GET", "HEAD"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   - Click **Save**. *(If you add a custom domain for your web dashboard later, add it to `AllowedOrigins` too.)*
5. **Create R2 API Keys:**
   - Go back to **R2 Object Storage** (main page) -> right sidebar click **Manage R2 API Tokens** -> **Create API token**.
   - **Token name:** `rempit-mcp-uploader`
   - **Permissions:** **Object Read & Write**
   - **Specify bucket(s):** select `rempit-mcp-media`
   - Click **Create API Token** and save:
     - **Access Key ID** -> `R2_ACCESS_KEY_ID`
     - **Secret Access Key** -> `R2_SECRET_ACCESS_KEY`
     - **Account ID** (visible in the R2 overview right sidebar) -> `R2_ACCOUNT_ID`

---

### Step 3: Create Developer Apps (Meta, Threads, TikTok)

Your OAuth Callback URL (used in all 3 apps below) is:
```text
https://asia-southeast1-rempit-mcp.cloudfunctions.net/oauthCallback
```

1. **Meta App (Facebook Pages + Instagram):**
   - Go to [Meta for Developers](https://developers.facebook.com/apps/) -> **Create App**.
   - Choose **Other** -> **Business** -> App name: `Rempit-mcp` -> **Create app**.
   - On the app dashboard, add **Facebook Login for Business** -> go to **Settings** -> under **Valid OAuth Redirect URIs**, paste your `oauthCallback` URL -> **Save changes**.
   - Left sidebar: **App settings** -> **Basic** -> copy **App ID** (`META_APP_ID`) and **App Secret** (`META_APP_SECRET`).
2. **Threads App:**
   - In the same Meta app dashboard, click **Add use case** (or create a Threads app) -> select **Access the Threads API** (`threads_basic`, `threads_content_publish`).
   - Go to **Use cases** -> **Threads** -> **Settings**:
     - Paste your `oauthCallback` URL into **Redirect Callback URLs**.
     - Copy **Threads App ID** (`THREADS_APP_ID`) and **Threads App Secret** (`THREADS_APP_SECRET`). *(Do not reuse `META_APP_ID` / `META_APP_SECRET` — Threads has its own ID & Secret.)*
3. **TikTok App:**
   - Go to [TikTok for Developers](https://developers.tiktok.com/) -> **Manage apps** -> **Connect an app**.
   - **App name:** `Rempit-mcp`
   - Add products: **Login Kit** and **Content Posting API**.
   - Add scopes: `user.info.basic`, `video.upload`, `video.publish`.
   - Under **Login Kit** -> **Redirect URI**, paste your `oauthCallback` URL.
   - Under **Content Posting API** -> **URL properties**, verify your R2 custom domain (`media.rempitartwork.com`).
   - Copy **Client Key** (`TIKTOK_CLIENT_KEY`) and **Client Secret** (`TIKTOK_CLIENT_SECRET`).

---

### Step 4: Generate Keys, Set Secrets & Deploy Backend

Run these in PowerShell inside `d:\Rempit-mcp\functions`:

```powershell
# 1. Generate a 64-char hex encryption key (for TOKEN_ENCRYPTION_KEY) and an MCP key (for MCP_API_KEY):
node -e "console.log('TOKEN_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex')); console.log('MCP_API_KEY=' + require('crypto').randomBytes(24).toString('hex'))"
```

```powershell
# 2. Install & build functions
cd d:\Rempit-mcp\functions
npm install
npm run build

# 3. Save secrets into Firebase Secret Manager (paste each value when prompted):
firebase functions:secrets:set TOKEN_ENCRYPTION_KEY
firebase functions:secrets:set R2_ACCOUNT_ID
firebase functions:secrets:set R2_ACCESS_KEY_ID
firebase functions:secrets:set R2_SECRET_ACCESS_KEY
firebase functions:secrets:set R2_BUCKET_NAME        # enter: rempit-mcp-media
firebase functions:secrets:set R2_PUBLIC_BASE_URL    # enter: https://media.rempitartwork.com
firebase functions:secrets:set META_APP_ID
firebase functions:secrets:set META_APP_SECRET
firebase functions:secrets:set THREADS_APP_ID
firebase functions:secrets:set THREADS_APP_SECRET
firebase functions:secrets:set TIKTOK_CLIENT_KEY
firebase functions:secrets:set TIKTOK_CLIENT_SECRET
firebase functions:secrets:set OWNER_EMAIL_ALLOWLIST # enter your Google email, e.g. you@gmail.com
firebase functions:secrets:set MCP_API_KEY           # paste the generated MCP_API_KEY

# 4. Deploy Firestore rules, indexes, and Functions:
cd d:\Rempit-mcp
firebase deploy --only firestore,functions
```

> **How to get `OWNER_UID`:**
> Once you run the Web Dashboard in Step 5 and sign in with Google once, go to **Firebase Console -> Authentication -> Users**, copy your **User UID**, then run:
> ```powershell
> firebase functions:secrets:set OWNER_UID
> firebase deploy --only functions
> ```

---

### Step 5: Run or Deploy the Web Dashboard (`web/`)

1. Copy `web\.env.example` to `web\.env.local` and fill in the 4 values from Step 1:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=rempit-mcp.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=rempit-mcp
   VITE_FUNCTIONS_BASE_URL=https://asia-southeast1-rempit-mcp.cloudfunctions.net
   ```
2. Run locally:
   ```powershell
   cd d:\Rempit-mcp\web
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`, sign in with Google, click **Accounts**, and connect **Facebook + Instagram**, **Threads**, and **TikTok**.
3. *(Optional)* Deploy to **Cloudflare Pages**: run `npm run build` in `web/` and upload `web/dist` in Cloudflare Dashboard -> **Workers & Pages -> Create -> Pages -> Upload assets**.

---

### Step 6: Connect Rempit-mcp to Claude Code (`mcp/`)

Build the MCP server:

```powershell
cd d:\Rempit-mcp\mcp
npm install
npm run build
```

Add this to your Claude Code MCP config (`~/.claude.json` or `.mcp.json` in your project):

```json
{
  "mcpServers": {
    "rempit-mcp": {
      "command": "node",
      "args": ["D:/Rempit-mcp/mcp/dist/index.js"],
      "env": {
        "REMPIT_API_BASE_URL": "https://asia-southeast1-rempit-mcp.cloudfunctions.net",
        "REMPIT_MCP_API_KEY": "YOUR_MCP_API_KEY"
      }
    }
  }
}
```

Restart Claude Code. You can now ask Claude Code to:
- `list_accounts` — Check connected social accounts
- `upload_media` — Upload a local image/MP4 directly to R2
- `schedule_post` — Schedule a post across FB, IG, Threads, and TikTok
- `list_posts` / `get_post` / `retry_post` / `delete_post` — Manage your queue
