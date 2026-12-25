import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy" };

/** Linked from the Google OAuth consent screen, which requires one. */
export default function PrivacyPage() {
  return (
    <main lang="en" className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8 text-sm leading-relaxed">
      <h1 className="text-2xl font-semibold">Privacy Policy</h1>
      <p>
        This is a personal app made for its owner&apos;s own use. New accounts cannot be created.
      </p>
      <h2 className="text-lg font-semibold">Google account data</h2>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        <li>Signing in with Google uses your name, email address and profile picture to identify you.</li>
        <li>
          If you connect Google Drive, the app uploads screenshots you choose to save and reads them back to show them to
          you. It can only access files it created itself, not anything else in your Drive.
        </li>
        <li>An access token for Google Drive is stored so that you do not have to connect again each time.</li>
      </ul>
      <h2 className="text-lg font-semibold">Storage and sharing</h2>
      <p>
        Account data, the token and the records you save are stored in Supabase, which hosts the app&apos;s database.
        Screenshots are stored in your own Google Drive. Google user data is not sold, used for advertising, or shared
        with anyone else.
      </p>
      <h2 className="text-lg font-semibold">Removing access</h2>
      <p>
        You can remove the app&apos;s access at any time in your{" "}
        <a href="https://myaccount.google.com/connections" className="underline underline-offset-4">
          Google Account settings
        </a>
        , and delete the screenshots in Google Drive.
      </p>
      <h2 className="text-lg font-semibold">Contact</h2>
      <p>Use the support email shown on the Google sign-in screen.</p>
    </main>
  );
}
