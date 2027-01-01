(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const status = $("premiumStatus");
  const action = $("planAction");
  const tabs = Array.from(document.querySelectorAll("[data-plan-tab]"));
  let token = "";
  let catalogue = [];
  let currentPlan = "basic";
  let upcoming = null;
  let paymentAvailable = false;
  let selectedPlan = "basic";

  const descriptions = {
    basic: "A simple way to get started with PRIME CBT.",
    pro: "More room to practise, prepare for mock exams and learn with AI support.",
    elite: "Extended premium access for a focused three-month learning period."
  };
  function message(text, type) {
    status.textContent = text || "";
    status.className = "status" + (type ? " " + type : "");
  }
  function formatBenefits(items) {
    $("planBenefits").innerHTML = (items || []).map(item =>
      '<li><span class="tick" aria-hidden="true">✓</span><span>' +
      String(item).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch])) +
      "</span></li>"
    ).join("");
  }
  function selectedData() {
    return catalogue.find(plan => plan.code === selectedPlan) || null;
  }
  function render() {
    const plan = selectedData();
    if (!plan) return;
    $("planName").textContent = plan.name;
    $("planPrice").textContent = plan.price_label || (plan.code === "basic" ? "Free" : "");
    $("planDuration").textContent = plan.duration_label || "";
    $("planDescription").textContent = descriptions[plan.code] || "";
    formatBenefits(plan.benefits);
    const isCurrent = selectedPlan === currentPlan;
    const isScheduled = Boolean(upcoming && upcoming.plan_code === selectedPlan);
    $("currentPlan").style.display = isCurrent || isScheduled ? "inline-flex" : "none";
    $("currentPlan").textContent = isScheduled ? "Scheduled next" : "Current plan";
    tabs.forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.planTab === selectedPlan)));
    if (isCurrent) {
      action.textContent = "Your current plan";
      action.disabled = true;
      $("planNote").textContent = "This is the plan currently active on your account.";
    } else if (isScheduled) {
      action.textContent = "Already scheduled";
      action.disabled = true;
      $("planNote").textContent = "This plan is already scheduled to begin after your current plan expires.";
    } else if (selectedPlan === "basic") {
      action.textContent = "Basic is free";
      action.disabled = true;
      $("planNote").textContent = "Basic is the free plan. A paid plan remains active until its expiry date.";
    } else if (upcoming) {
      action.textContent = "Plan change scheduled";
      action.disabled = true;
      $("planNote").textContent = "You already have a future plan scheduled. It will activate after your current term.";
    } else if (!paymentAvailable) {
      action.textContent = "Checkout unavailable";
      action.disabled = true;
      $("planNote").textContent = "Paystack checkout is not configured in Cloudflare yet. No payment has been attempted.";
    } else {
      action.textContent = currentPlan === "basic" ? "Continue with " + plan.name : "Schedule " + plan.name;
      action.disabled = false;
      $("planNote").textContent = "Secure payment is confirmed by PRIME CBT before access is activated.";
    }
  }
  async function api(path, body) {
    const response = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: Object.assign({ authorization: "Bearer " + token }, body ? { "content-type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The request could not be completed.");
    return data;
  }
  async function load() {
    const data = await api("/api/premium");
    catalogue = data.plans || [];
    currentPlan = data.current_plan || "basic";
    upcoming = data.upcoming_subscription || null;
    paymentAvailable = Boolean(data.payment_available);
    render();
    if (data.subscription?.ends_at) {
      const end = new Date(data.subscription.ends_at);
      $("planNote").textContent = "Your " + currentPlan.toUpperCase() + " plan is active until " +
        end.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" }) + ".";
      if (selectedPlan === currentPlan) render();
    }
    if (upcoming?.starts_at) {
      const start = new Date(upcoming.starts_at);
      $("planNote").textContent = "Your " + upcoming.plan_code.toUpperCase() + " plan is scheduled to begin " +
        start.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" }) + ".";
    }
  }
  async function verifyReturn() {
    const params = new URLSearchParams(location.search);
    const reference = params.get("payment_ref") || params.get("reference") || params.get("trxref");
    if (!reference) return;
    message("Confirming your Paystack payment…");
    action.disabled = true;
    try {
      const result = await api("/api/payments/verify", { reference });
      message(result.already_processed ? "Your payment was already confirmed." : "Payment confirmed. Your plan is active or scheduled.", "success");
      history.replaceState({}, "", location.pathname);
      await load();
    } catch (error) {
      message(error.message || "We could not confirm this payment yet. Refresh this page to retry.", "error");
      action.disabled = true;
    }
  }
  async function startCheckout() {
    const plan = selectedData();
    if (!plan || !["pro", "elite"].includes(plan.code)) return;
    action.disabled = true;
    message("Preparing secure checkout…");
    try {
      const result = await api("/api/payments/init", { plan_code: plan.code });
      if (!result.authorization_url) throw new Error("Paystack did not return a checkout link.");
      location.assign(result.authorization_url);
    } catch (error) {
      message(error.message || "Checkout could not be started.", "error");
      render();
    }
  }
  tabs.forEach(tab => tab.addEventListener("click", () => {
    selectedPlan = tab.dataset.planTab;
    message("");
    render();
  }));
  action.addEventListener("click", startCheckout);

  async function init() {
    try {
      if (!window.PrimeAuth || !window.PrimeAuth.client) throw new Error("The account service could not be loaded.");
      const ready = await window.PrimeAuth.waitForInitialSession();
      const session = ready && ready.session;
      token = session && session.access_token || "";
      if (!token) {
        location.replace("/auth.html?next=" + encodeURIComponent("/premium.html"));
        return;
      }
      await load();
      await verifyReturn();
    } catch (error) {
      message(error.message || "Premium plans could not be loaded.", "error");
      action.disabled = true;
      action.textContent = "Try again";
      action.onclick = () => location.reload();
    }
  }
  init();
})();
