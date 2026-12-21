(function () {
  var ATTRIBUTION_KEYS = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "gclid",
    "gbraid",
    "wbraid",
    "fbclid",
    "msclkid",
  ];
  var STORAGE_KEY = "mynt_attribution";
  var FORM_START_PREFIX = "mynt_form_start:";
  var MAX_VALUE_LENGTH = 256;

  var FORM_NAMES = {
    "hero-form": "hero_enquiry",
    "contact-form": "contact_enquiry",
    "business-form": "business_enquiry",
    "tax-return-form": "personal_tax_return",
  };

  function clip(value) {
    return String(value || "")
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .trim()
      .slice(0, MAX_VALUE_LENGTH);
  }

  function readStoredAttribution() {
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (err) {
      return {};
    }
  }

  function writeStoredAttribution(data) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {}
  }

  function readQueryAttribution() {
    var params = new URLSearchParams(window.location.search);
    var found = {};
    ATTRIBUTION_KEYS.forEach(function (key) {
      var value = clip(params.get(key));
      if (value) found[key] = value;
    });
    return found;
  }

  function captureAttribution() {
    var stored = readStoredAttribution();
    if (stored && stored._captured) {
      var existing = {};
      ATTRIBUTION_KEYS.forEach(function (key) {
        existing[key] = clip(stored[key] || "");
      });
      existing.landing_page = clip(stored.landing_page || "");
      return existing;
    }

    var incoming = readQueryAttribution();
    var next = { _captured: true };

    ATTRIBUTION_KEYS.forEach(function (key) {
      next[key] = clip(incoming[key] || "");
    });
    next.landing_page = clip(window.location.href.split("#")[0]);

    writeStoredAttribution(next);

    var captured = {};
    ATTRIBUTION_KEYS.concat(["landing_page"]).forEach(function (key) {
      captured[key] = next[key];
    });
    return captured;
  }

  function getAttribution() {
    return captureAttribution();
  }

  function isLeadForm(form) {
    if (!form || form.tagName !== "FORM") return false;
    return (
      form.classList.contains("lead-form") ||
      form.classList.contains("contact-form") ||
      form.id === "tax-return-form"
    );
  }

  function formName(form) {
    return FORM_NAMES[form.id] || form.getAttribute("name") || form.id || "enquiry";
  }

  function fillFormAttribution(form) {
    var data = getAttribution();
    ATTRIBUTION_KEYS.concat(["landing_page"]).forEach(function (key) {
      var input = form.querySelector('input[type="hidden"][name="' + key + '"]');
      if (!input) {
        input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        form.appendChild(input);
      }
      input.value = data[key] || "";
    });
  }

  function fillAllLeadForms() {
    document.querySelectorAll("form").forEach(function (form) {
      if (isLeadForm(form)) fillFormAttribution(form);
    });
  }

  function trackGaEvent(name, params) {
    try {
      if (typeof window.trackGaEvent === "function") {
        window.trackGaEvent(name, params);
        return;
      }
      if (typeof window.gtag === "function") {
        window.gtag("event", name, params);
        return;
      }
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(Object.assign({ event: name }, params || {}));
    } catch (err) {}
  }

  function formStartStorageKey(form) {
    return FORM_START_PREFIX + formName(form);
  }

  function hasFormStarted(form) {
    try {
      return sessionStorage.getItem(formStartStorageKey(form)) === "1";
    } catch (err) {
      return form.getAttribute("data-form-started") === "1";
    }
  }

  function markFormStarted(form) {
    form.setAttribute("data-form-started", "1");
    try {
      sessionStorage.setItem(formStartStorageKey(form), "1");
    } catch (err) {}
  }

  function isFormField(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = node.tagName;
    if (tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA") return false;
    if (tag === "INPUT") {
      var type = (node.getAttribute("type") || "text").toLowerCase();
      if (type === "hidden" || type === "submit" || type === "button" || type === "reset") {
        return false;
      }
    }
    return true;
  }

  function maybeTrackFormStart(event) {
    var field = event.target;
    if (!isFormField(field)) return;
    var form = field.form || (field.closest && field.closest("form"));
    if (!isLeadForm(form) || hasFormStarted(form)) return;
    markFormStarted(form);
    trackGaEvent("form_start", { form_name: formName(form) });
  }

  function trackFormStep(form, step, stepName) {
    if (!isLeadForm(form)) return;
    var stepNumber = Number(step);
    if (!isFinite(stepNumber) || stepNumber < 1) return;
    var lastStep = Number(form.getAttribute("data-last-form-step") || "0");
    if (lastStep === stepNumber) return;
    form.setAttribute("data-last-form-step", String(stepNumber));
    trackGaEvent("form_step", {
      form_name: formName(form),
      form_step: stepNumber,
      step_name: clip(stepName || "step_" + stepNumber),
    });
  }

  function currentStepFromForm(form) {
    var marked =
      form.querySelector("[data-form-step][aria-current='step']") ||
      form.querySelector("[data-form-step].is-active") ||
      form.querySelector("[data-step][aria-current='step']") ||
      form.querySelector("[data-step].is-active");
    if (!marked) return null;
    var step = marked.getAttribute("data-form-step") || marked.getAttribute("data-step");
    var name =
      marked.getAttribute("data-step-name") ||
      marked.getAttribute("aria-label") ||
      "";
    return { step: step, name: name };
  }

  function bindMultiStepForm(form) {
    var steps = form.querySelectorAll("[data-form-step], [data-step]");
    if (!steps.length) return;

    var initial = currentStepFromForm(form);
    if (initial) {
      form.setAttribute("data-last-form-step", String(initial.step));
    }

    form.addEventListener("click", function (event) {
      var node = event.target;
      if (node && node.nodeType !== 1) node = node.parentElement;
      var control =
        node &&
        node.closest &&
        node.closest("[data-form-step-to], [data-next-step], [data-prev-step]");
      if (!control || !form.contains(control)) return;
      var nextStep =
        control.getAttribute("data-form-step-to") ||
        control.getAttribute("data-next-step") ||
        control.getAttribute("data-prev-step");
      var stepName = control.getAttribute("data-step-name") || "";
      window.setTimeout(function () {
        var current = currentStepFromForm(form);
        trackFormStep(
          form,
          (current && current.step) || nextStep,
          (current && current.name) || stepName
        );
      }, 0);
    });

    if (typeof MutationObserver === "function") {
      var observer = new MutationObserver(function () {
        var current = currentStepFromForm(form);
        if (current) trackFormStep(form, current.step, current.name);
      });
      observer.observe(form, {
        attributes: true,
        subtree: true,
        attributeFilter: ["class", "hidden", "aria-current", "aria-hidden"],
      });
    }
  }

  function bindFormTracking() {
    document.addEventListener("focusin", maybeTrackFormStart);
    document.addEventListener("change", maybeTrackFormStart);
    document.addEventListener("input", maybeTrackFormStart);

    document.addEventListener(
      "submit",
      function (event) {
        var form = event.target;
        if (isLeadForm(form)) fillFormAttribution(form);
      },
      true
    );

    document.addEventListener("mynt:form-step", function (event) {
      var detail = event.detail || {};
      var form =
        detail.form ||
        (event.target && event.target.closest && event.target.closest("form"));
      if (!form) return;
      trackFormStep(form, detail.step, detail.stepName || detail.step_name);
    });

    document.querySelectorAll("form").forEach(function (form) {
      if (isLeadForm(form)) bindMultiStepForm(form);
    });
  }

  function attachAttributionToLeadRequests() {
    if (typeof window.fetch !== "function" || window.fetch.__myntAttribution) return;
    var originalFetch = window.fetch;
    function wrappedFetch(input, init) {
      try {
        var url = typeof input === "string" ? input : input && input.url;
        if (
          url &&
          String(url).indexOf("/api/leads") !== -1 &&
          init &&
          typeof init.body === "string"
        ) {
          var body = JSON.parse(init.body);
          if (body && typeof body === "object") {
            var attribution = getAttribution();
            ATTRIBUTION_KEYS.concat(["landing_page"]).forEach(function (key) {
              if (attribution[key]) body[key] = attribution[key];
            });
            init = Object.assign({}, init, { body: JSON.stringify(body) });
          }
        }
      } catch (err) {}
      return originalFetch.call(this, input, init);
    }
    wrappedFetch.__myntAttribution = true;
    window.fetch = wrappedFetch;
  }

  captureAttribution();
  attachAttributionToLeadRequests();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      fillAllLeadForms();
      bindFormTracking();
    });
  } else {
    fillAllLeadForms();
    bindFormTracking();
  }

  window.MyntAttribution = {
    keys: ATTRIBUTION_KEYS.slice(),
    get: getAttribution,
    fillForms: fillAllLeadForms,
  };
  window.MyntForms = {
    trackStep: trackFormStep,
  };
})();
