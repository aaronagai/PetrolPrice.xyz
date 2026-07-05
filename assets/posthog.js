/**
 * PostHog analytics (pageview/pageleave autocapture only — no session
 * recording). Skipped on localhost/127.0.0.1 so local dev never pollutes
 * production analytics.
 */
(function () {
  try {
    var h = window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1' || h === '') return;
  } catch (_) {
    return;
  }

  !function (t, e) {
    var o, n, p, r;
    e.__SV || (window.posthog = e, e._i = [], e.init = function (i, s, a) {
      function g(t, e) {
        var o = e.split('.');
        2 == o.length && (t = t[o[0]], e = o[1]);
        t[e] = function () {
          t.uploadLater && t.uploadLater() || t.push([e].concat(Array.prototype.slice.call(arguments, 0)));
        };
      }
      (p = t.createElement('script')).type = 'text/javascript';
      p.crossOrigin = 'anonymous';
      p.async = !0;
      p.src = s.api_host.replace('.i.posthog.com', '-assets.i.posthog.com') + '/static/array.js';
      (r = t.getElementsByTagName('script')[0]).parentNode.insertBefore(p, r);
      var u = e;
      for (void 0 !== a ? u = e[a] = [] : a = 'posthog', u.people = u.people || [],
        u.toString = function (t) {
          var e = 'posthog';
          return 'posthog' !== a && (e += '.' + a), t || (e += ' (stub)'), e;
        },
        u.people.toString = function () { return u.toString(1) + '.people (stub)'; },
        o = 'init Ie Ts Ms Ee Es Rs capture Ge calculateEventProperties Os register register_once register_for_session unregister unregister_for_session Is getFeatureFlag getFeatureFlagPayload isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSurveysLoaded onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups getFlagPayloads getSurveysAndEvaluate reloadCsp startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile ks bs createPersonProfileForFlags detectBrowserLanguage optIn optOut opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug'.split(' '),
        n = 0; n < o.length; n++) g(u, o[n]);
      e._i.push([i, s, a]);
    }, e.__SV = 1);
  }(document, window.posthog || []);

  posthog.init('phc_uaRFqYSpKgYtNqmPuHB3T6SbQgWokdX9d9HSDjMYgXyw', {
    api_host: 'https://us.i.posthog.com',
    person_profiles: 'identified_only',
    disable_session_recording: true,
    /* The SDK's own automatic initial-pageview trigger doesn't fire when
       init runs this late (we defer loading until window.load for perf) —
       confirmed via direct testing: capture_pageview stays true but no
       $pageview is ever sent on its own, while a manual capture() always
       succeeds. Disable the automatic one and fire it ourselves below so
       there's exactly one pageview per load, deterministically. */
    capture_pageview: false,
  });
  posthog.capture('$pageview');
})();
