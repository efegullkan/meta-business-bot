# Connecting a Facebook Page and Instagram account

This guide connects the bot to a real Facebook Page and its linked Instagram **professional** (Business or Creator) account.

> Meta's dashboard changes often. Labels may differ slightly, but the concepts stay the same. Official references: [Webhooks](https://developers.facebook.com/docs/graph-api/webhooks), [Messenger Platform](https://developers.facebook.com/docs/messenger-platform), [Instagram Platform](https://developers.facebook.com/docs/instagram-platform).

## 1. Prerequisites

- A Facebook Page you manage.
- An Instagram professional account **linked to that Page** (Instagram → Settings → Account type and tools / Linked accounts).
- A [Meta for Developers](https://developers.facebook.com/) account.

## 2. Create the app

1. **My Apps → Create app**, choose the *Business* type (or the use cases for Messenger and Instagram).
2. Add the **Messenger** and **Instagram** products/use cases ("Instagram API with Facebook Login").
3. Copy **App settings → Basic → App secret** into `META_APP_SECRET`.

## 3. Permissions

The bot needs these permissions:

| Permission | Used for |
|---|---|
| `pages_show_list`, `pages_manage_metadata` | Finding the Page and subscribing it to webhooks |
| `pages_messaging` | Replying on Messenger |
| `pages_read_engagement`, `pages_manage_engagement` | Reading and replying to Facebook Page comments |
| `instagram_basic` | Reading the Instagram account |
| `instagram_manage_messages` | Replying to Instagram DMs |
| `instagram_manage_comments` | Replying to Instagram comments |

While the app is in **Development mode**, only people with a role on the app (admins, developers, testers) trigger webhooks. To serve real customers, complete **App Review** for these permissions and switch the app to **Live**.

## 4. Get a long-lived Page access token

For production, use a **System User** token, which does not expire:

1. Go to Business Settings → **Users → System users** and add a system user.
2. **Assign assets** → your Page (full control) and your app.
3. **Generate new token** for your app, and tick the permissions above.

For quick testing you can instead use the Graph API Explorer: get a User token with the permissions, then call `GET /me/accounts`. The `access_token` of your Page is a Page token. Short-lived tokens expire after about an hour.

Put the token in `META_PAGE_ACCESS_TOKEN`.

## 5. Find your IDs

```http
GET /me/accounts                                     → Page "id"           → META_PAGE_ID
GET /{page-id}?fields=instagram_business_account      → "instagram_business_account.id" → META_IG_ACCOUNT_ID
```

After restarting the bot, **Settings → Meta connection → Test connection** should show your Page name and Instagram username.

## 6. Expose the webhook

Meta needs a public **HTTPS** URL:

- **Production:** deploy behind HTTPS (for example nginx or Caddy, or a PaaS such as Render, Railway or Fly.io) and set `PUBLIC_URL`.
- **Local development:** set `TUNNEL=ngrok` and `NGROK_AUTHTOKEN` (free account), then install the SDK once with `npm install @ngrok/ngrok`. The public URL is printed at startup and shown in the dashboard. Add `NGROK_DOMAIN` for a URL that stays the same between restarts.

Callback URL: `https://<your-domain>/webhook`

## 7. Configure webhooks

In the App Dashboard → Webhooks (or in the Messenger / Instagram settings):

| Object | Callback URL | Verify token | Fields |
|---|---|---|---|
| **Page** | `https://…/webhook` | `META_VERIFY_TOKEN` | `messages`, `feed` |
| **Instagram** | `https://…/webhook` | `META_VERIFY_TOKEN` | `messages`, `comments` |

Meta calls `GET /webhook` to verify the URL. You will see `Webhook subscription verified by Meta` in the live logs.

Then **subscribe your Page to the app**. In the Messenger settings, add your Page under *Webhooks* and select the fields, or use the API:

```http
POST /{page-id}/subscribed_apps?subscribed_fields=messages,feed
Authorization: Bearer <page-access-token>
```

## 8. Go live safely

1. Turn on **Dry-run mode** in Settings.
2. Comment on a post or send a DM from a test account. The Activity page shows what the bot *would* answer.
3. Tune your rules in the Playground.
4. Turn off dry-run.

## Troubleshooting

| Symptom | Check |
|---|---|
| Verification fails (403) | `META_VERIFY_TOKEN` matches exactly; the URL ends with `/webhook` |
| `Rejected webhook with an invalid signature` | `META_APP_SECRET` belongs to the same app that sends the webhooks |
| No events arrive | The Page is subscribed (`subscribed_apps`), the fields are selected, the app is Live or you are testing with an app-role account |
| `(#10) … permission` errors | The token is missing a permission from step 3, or App Review is not complete |
| `(#200)` on Instagram DMs | Allow access to messages: Instagram app → Settings → Messages → Connected tools |
| Replies marked *Dry-run* | Token or Page ID is missing, or dry-run is on in Settings |
