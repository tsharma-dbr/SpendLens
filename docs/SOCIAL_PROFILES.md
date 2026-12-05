# Social profiles in SpendLens

Open **Social profiles** from the navigation menu after signing in. On a phone, open the menu in the top bar. Members can follow any saved link. Administrators can select **Manage links**, choose a platform, paste its HTTPS address and select **Save link**. **Remove link** hides an account from the workspace, including one supplied with the project.

The initial installation shows the repository owner's [GitHub profile](https://github.com/tsharma-dbr). The other platforms become visible to members when an administrator adds their URLs. Profile links open in a new tab or the device browser. The destination controls access to its content.

| Platform | Accepted address |
| --- | --- |
| X | A profile on x.com or twitter.com |
| Facebook | A named page, a people profile or profile.php with a numeric id |
| Instagram | An Instagram username |
| LinkedIn | A personal, company or school profile |
| GitHub | A user or organization profile |
| YouTube | A channel handle, channel ID or legacy user or custom channel URL |
| Discord | A user, server, channel or a server invitation intended for members |
| Slack | A workspace homepage, team profile or workspace channel URL |

Use the public URL or a destination you intend to share with all SpendLens members. This feature stores links. It requires no social account passwords or access tokens.

## How settings are saved

The backend stores one setting per platform and Clerk environment in MongoDB. Editing one platform preserves the others. Saving a link changes the current installation immediately. To distribute a different set of starting links in source or a future ZIP, edit `backend/resources/social_profiles.json`. Existing database settings take precedence, including explicitly removed links.

Android and Apple clients use the same signed-in web workspace. Deploy the updated backend and frontend together for the navigation entry and editor to appear on the hosted site.
