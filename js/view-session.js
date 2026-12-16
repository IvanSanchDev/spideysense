// One view's lifecycle (0.2 spec 10), for the pages that poll or hold listeners while they show:
// the admin center, a survey's admin page, the presenter screen and the deck.
//
// A view module keeps one slot, `const slot = viewSlot()`, and exports `() => slot.stop()` to the
// router as its stop(). Each render calls `slot.start()`, which ends the session drawn before and
// returns a new Session:
//   alive          true until stop(); an answer that arrives later checks it before drawing.
//   every(ms, fn)  the session's one timer (a second call replaces it). A tick is skipped while
//                  the page is hidden, while the last tick's promise is still running, and once
//                  stopped; when the page shows again with the timer running, one tick runs at once.
//   stopTimer()    ends the ticks
//   onStop(fn)     a cleanup that stop() runs once (a listener to remove, an onAdminChange unfollow);
//                  on a session already stopped it runs at once.
//   stop()         alive false, the timer cleared, the visibility listener removed, every onStop run;
//                  a cleanup that throws is logged and the others still run.
//
// latest() is the guard against stale responses: begin() numbers a new request and returns its
// check, true until the next begin(); begin.current() checks the newest request without starting one.

function createSession() {
  let alive = true;
  let timer = null;
  let tick = null;
  let running = false; // a tick's promise has not settled yet
  let watched = null; // the document whose visibilitychange the session listens to
  const cleanups = [];

  function run() {
    if (!alive || running || document.hidden) return;
    let result;
    try {
      result = tick();
    } catch (err) {
      console.error(err);
      return;
    }
    if (!result || typeof result.then !== 'function') return;
    running = true;
    result.then(() => { running = false; }, (err) => {
      running = false;
      console.error(err);
    });
  }

  // Hidden: the ticks do nothing (see run). Shown again: catch up at once.
  function onVisible() {
    if (alive && timer !== null && !document.hidden) run();
  }

  function runCleanups() {
    for (const fn of cleanups.splice(0)) {
      try {
        fn();
      } catch (err) {
        console.error(err);
      }
    }
  }

  function stopTimer() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  return {
    get alive() { return alive; },
    every(ms, fn) {
      stopTimer();
      if (!alive) return;
      tick = fn;
      if (!watched) {
        watched = document;
        watched.addEventListener('visibilitychange', onVisible);
      }
      timer = setInterval(run, ms);
    },
    stopTimer,
    // On a session already stopped the cleanup runs at once, so nothing registered late is left behind.
    onStop(fn) {
      cleanups.push(fn);
      if (!alive) runCleanups();
    },
    stop() {
      if (!alive) return;
      alive = false;
      stopTimer();
      if (watched) watched.removeEventListener('visibilitychange', onVisible);
      watched = null;
      runCleanups();
    },
  };
}

export function viewSlot() {
  let current = null;
  const stop = () => {
    const session = current;
    current = null;
    if (session) session.stop();
  };
  return {
    start() {
      stop();
      current = createSession();
      return current;
    },
    stop,
  };
}

export function latest() {
  let newest = 0;
  const checkFor = (n) => () => n === newest;
  const begin = () => {
    newest += 1;
    return checkFor(newest);
  };
  begin.current = () => checkFor(newest);
  return begin;
}
