import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { adoptHostSession } from '@/lib/nativeHostSession';

/**
 * The bridge that lets the register portal adopt the session the Sunnydale One
 * app already holds.
 *
 * Two things are worth proving here. The reply carries a bearer token, so a
 * message from any origin other than the portal's own must be discarded
 * outright rather than treated as unlikely. And 'pending' has to actually be
 * retried — the portal asks before the app has finished its role lookup, and
 * answering that with a flat "no" is what produced a login form inside the app
 * for a member of staff who was entitled to it.
 */

/**
 * The bridge trusts the document's own origin and nothing else, so a reply must
 * come from exactly the origin this page is served on. In production that is
 * sunnydaleone.vercel.app; under the test runner it is whatever jsdom says, and
 * hard-coding the production host here would have the tests passing for the
 * wrong reason.
 */
const TRUSTED = window.location.origin;

/** Builds a host that replies with the given payloads, one per request. */
function hostScripted(replies: Array<Record<string, unknown>>, replyOrigin = TRUSTED) {
  let call = 0;
  (window as any).ReactNativeWebView = {
    postMessage: () => {
      const payload = replies[Math.min(call, replies.length - 1)];
      call++;
      if (!payload) return;
      setTimeout(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: replyOrigin,
            data: JSON.stringify(payload),
          }),
        );
      }, 0);
    },
  };
}

const READY = {
  type: 'sunnydale-host:session',
  state: 'ready',
  session: { access_token: 'access-1', refresh_token: 'refresh-1' },
};

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  delete (window as any).ReactNativeWebView;
  vi.useRealTimers();
});

describe('adoptHostSession', () => {
  it('adopts the session when the host is ready straight away', async () => {
    hostScripted([READY]);
    expect(await adoptHostSession()).toEqual({
      access_token: 'access-1',
      refresh_token: 'refresh-1',
    });
  });

  it('is a no-op in a plain browser, which is how most staff use the portal', async () => {
    delete (window as any).ReactNativeWebView;
    expect(await adoptHostSession()).toBeNull();
  });

  it('retries while the host says pending, then adopts', async () => {
    hostScripted([
      { type: 'sunnydale-host:session', state: 'pending' },
      { type: 'sunnydale-host:session', state: 'pending' },
      READY,
    ]);
    expect(await adoptHostSession()).toEqual({ access_token: 'access-1', refresh_token: 'refresh-1' });
  });

  it('gives up rather than adopting when pending never resolves', async () => {
    vi.useFakeTimers();
    hostScripted([{ type: 'sunnydale-host:session', state: 'pending' }]);

    const pending = adoptHostSession();
    await vi.advanceTimersByTimeAsync(9000);
    expect(await pending).toBeNull();
  });

  it('stops immediately when the host denies, without retrying', async () => {
    let calls = 0;
    (window as any).ReactNativeWebView = {
      postMessage: () => {
        calls++;
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', {
              origin: TRUSTED,
              data: JSON.stringify({ type: 'sunnydale-host:session', state: 'denied' }),
            }),
          );
        }, 0);
      },
    };
    expect(await adoptHostSession()).toBeNull();
    expect(calls).toBe(1);
  });

  it('ignores a reply from an origin that is not the portal', async () => {
    hostScripted([READY], 'https://evil.example');
    expect(await adoptHostSession()).toBeNull();
  });

  it('treats a ready reply carrying no session as no session', async () => {
    hostScripted([{ type: 'sunnydale-host:session', state: 'ready', session: null }]);
    expect(await adoptHostSession()).toBeNull();
  });

  it('gives up rather than hanging when the host never answers', async () => {
    vi.useFakeTimers();
    (window as any).ReactNativeWebView = { postMessage: () => {} };

    const pending = adoptHostSession();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toBeNull();
  });
});