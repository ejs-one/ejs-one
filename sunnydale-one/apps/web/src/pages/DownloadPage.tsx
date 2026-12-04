import { APP_RELEASE } from '@/lib/appRelease';
import { SCHOOL } from '@sunnydaleone/shared';

/**
 * The public download page.
 *
 * Deliberately outside AppShell and outside the signed-in branch of App.tsx:
 * a parent who has just been handed this link has no account yet, and asking
 * them to sign in before they can even get the app is a wall in front of the
 * thing they came for. It sits beside /login and /signup as a public route.
 *
 * Everything it shows comes from APP_RELEASE, so publishing a new build means
 * editing one file rather than hunting through copy on a page.
 */
export function DownloadPage() {
  return (
    <div className="min-h-screen bg-slate-100">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-5">
          <img src="/school-badge.png" alt="" className="h-12 w-12 shrink-0" />
          <div>
            <p className="text-lg font-bold leading-tight text-slate-900">{SCHOOL.shortName}</p>
            <p className="text-sm font-medium text-slate-500">{SCHOOL.appName}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <section>
          <h1 className="text-2xl font-bold text-slate-900">Get the {SCHOOL.appName} app</h1>
          <p className="mt-1 text-slate-600">
            Attendance, messages and school fees, on your phone. Use the same account you use on
            the web portal — there is no separate app login.
          </p>
        </section>

        <a
          href={`/downloads/${APP_RELEASE.fileName}`}
          download
          className="block bg-brand-600 px-6 py-4 text-center text-base font-semibold text-white hover:bg-brand-700"
        >
          Download for Android ({APP_RELEASE.sizeLabel})
        </a>

        <section className="border border-slate-200 bg-white p-5">
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Version
              </dt>
              <dd className="text-sm font-medium text-slate-900">{APP_RELEASE.version}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Released
              </dt>
              <dd className="text-sm font-medium text-slate-900">{APP_RELEASE.releasedOn}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Requires
              </dt>
              <dd className="text-sm font-medium text-slate-900">{APP_RELEASE.minAndroid}</dd>
            </div>
          </dl>
        </section>

        <section className="border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Installing it</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>
              Tap the download button above. Your phone will ask whether to allow downloads from
              this site — choose <strong>Allow</strong>.
            </li>
            <li>
              When the download finishes, tap the notification, or open your Files app and tap{' '}
              <code className="bg-slate-100 px-1">{APP_RELEASE.fileName}</code>.
            </li>
            <li>
              Android will warn that the app came from outside the Play Store. Tap{' '}
              <strong>Install anyway</strong>, then <strong>Open</strong>. This warning is expected
              and is not a sign of a problem.
            </li>
            <li>Sign in with your usual school email address and password.</li>
          </ol>
          <p className="mt-4 border-l-2 border-slate-300 pl-3 text-sm text-slate-600">
            Updating later is the same three steps. When a newer version is released, this page is
            where the new download appears — the app will also tell you when one is available.
          </p>
        </section>

        <section className="border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">If something goes wrong</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-700">
            <li>
              <strong>“App not installed”.</strong> Most often an older copy is already on the
              phone. Uninstall {SCHOOL.appName} first, then install again. Note that uninstalling
              signs you out, so have your password to hand.
            </li>
            <li>
              <strong>The install button does nothing.</strong> Open the download from your phone's
              browser rather than from a messaging app — messaging apps often block installers.
            </li>
            <li>
              <strong>Still stuck?</strong> Message the office from the web portal and we will
              sort it out.
            </li>
          </ul>
        </section>

        <p className="pb-4 text-center text-sm text-slate-500">
          Already have the app?{' '}
          <a className="text-brand-600 underline underline-offset-2" href="/login">
            Sign in
          </a>
        </p>
      </main>
    </div>
  );
}