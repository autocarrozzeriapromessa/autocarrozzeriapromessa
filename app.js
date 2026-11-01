import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./supabase-config.js";

const $ = (selector) => document.querySelector(selector);
const authPanel = $("#auth-panel");
const dashboard = $("#dashboard");
const authMessage = $("#auth-message");
const dashboardMessage = $("#dashboard-message");
const membershipRules = {
  euro_per_point: 10,
  silver_points: 100,
  gold_points: 250,
  platinum_points: 500,
  silver_discount: 10,
  gold_discount: 20,
  platinum_discount: 30,
};

$("#current-year").textContent = String(new Date().getFullYear());

function setMessage(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.hidden = false;
}

function clearMessage(element) {
  element.textContent = "";
  element.classList.remove("is-error");
  element.hidden = true;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "medium" }).format(new Date(value));
}

function getMembership(points, rules) {
  if (points >= rules.platinum_points) {
    return { name: "PLATINUM", discount: rules.platinum_discount, next: null };
  }
  if (points >= rules.gold_points) {
    return {
      name: "ORO",
      discount: rules.gold_discount,
      next: rules.platinum_points - points,
      nextName: "Platinum",
    };
  }
  if (points >= rules.silver_points) {
    return {
      name: "ARGENTO",
      discount: rules.silver_discount,
      next: rules.gold_points - points,
      nextName: "Oro",
    };
  }
  return {
    name: "MEMBRO",
    discount: 0,
    next: rules.silver_points - points,
    nextName: "Argento",
  };
}

function setFormBusy(form, busy) {
  form.querySelectorAll("button").forEach((button) => {
    button.disabled = busy;
  });
}

async function runForm(form, messageElement, action, successMessage) {
  clearMessage(messageElement);
  setFormBusy(form, true);
  try {
    await action();
    if (successMessage) setMessage(messageElement, successMessage);
  } catch (error) {
    setMessage(
      messageElement,
      error instanceof Error ? error.message : "Si è verificato un errore. Riprova.",
      true,
    );
  } finally {
    setFormBusy(form, false);
  }
}

function fillSettings(settings) {
  membershipRules.euro_per_point = Number(settings.euro_per_point);
  membershipRules.silver_points = settings.silver_points;
  membershipRules.gold_points = settings.gold_points;
  membershipRules.platinum_points = settings.platinum_points;
  membershipRules.silver_discount = settings.silver_discount;
  membershipRules.gold_discount = settings.gold_discount;
  membershipRules.platinum_discount = settings.platinum_discount;

  $("#setting-euro").value = settings.euro_per_point;
  $("#setting-silver-points").value = settings.silver_points;
  $("#setting-silver-discount").value = settings.silver_discount;
  $("#setting-gold-points").value = settings.gold_points;
  $("#setting-gold-discount").value = settings.gold_discount;
  $("#setting-platinum-points").value = settings.platinum_points;
  $("#setting-platinum-discount").value = settings.platinum_discount;
}

function renderCustomer(profile, settings, promotions, history) {
  const points = profile.points;
  const membership = getMembership(points, settings);
  const membershipStart = membership.name === "PLATINUM"
    ? settings.platinum_points
    : membership.name === "ORO"
      ? settings.gold_points
      : membership.name === "ARGENTO"
        ? settings.silver_points
        : 0;
  const progress = membership.next === null
    ? 100
    : Math.min(100, Math.max(0, ((points - membershipStart) / (membership.next + points - membershipStart)) * 100));
  const nextText = membership.next === null
    ? "Hai raggiunto il livello più alto del programma fedeltà."
    : `Ancora ${membership.next} punti per il livello ${membership.nextName}.`;

  $("#welcome-title").textContent = `Bentornato${profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.`;
  $("#member-name").textContent = profile.full_name || profile.email;
  $("#member-code").textContent = profile.id.replaceAll("-", "").toUpperCase().match(/.{1,4}/g).join(" ");
  $("#member-tier").textContent = membership.name;
  $("#customer-points").textContent = String(points);
  $("#points-progress-bar").style.width = `${progress}%`;
  $(".points-progress").setAttribute("aria-valuenow", String(Math.round(progress)));
  $("#points-next").textContent = nextText;
  $("#customer-discount").textContent = String(membership.discount);
  $("#customer-tier").textContent = membership.discount
    ? `Sconto fedeltà livello ${membership.name.toLowerCase()}`
    : `Raggiungi ${settings.silver_points} punti per il primo sconto`;

  $("#customer-promotions").innerHTML = promotions.length
    ? promotions.map((promotion) => `
      <article class="promotion-item">
        <div>
          <h3>${escapeHtml(promotion.title)}</h3>
          <p>${escapeHtml(promotion.description || "Un vantaggio speciale riservato a te.")}${promotion.expires_at ? ` · Valida fino al ${formatDate(promotion.expires_at)}` : ""}</p>
        </div>
        <strong class="promotion-value">-${promotion.discount_percent}%</strong>
      </article>`).join("")
    : `<p class="empty-state">${profile.marketing_opt_in
      ? "Nessuna promozione attiva al momento. Torna presto a trovarci."
      : "Le promozioni sono disattivate. Attiva la tua preferenza qui sotto per vederle quando saranno disponibili."}</p>`;
  $("#promotion-count").textContent = String(promotions.length);
  $("#marketing-opt-in").checked = profile.marketing_opt_in;

  $("#customer-history").innerHTML = history.length
    ? history.map((entry) => `
      <article class="history-item">
        <div><p>${escapeHtml(entry.reason)}</p><p>${formatDate(entry.created_at)}</p></div>
        <span class="${entry.delta > 0 ? "positive" : "negative"}">${entry.delta > 0 ? "+" : ""}${entry.delta} punti</span>
      </article>`).join("")
    : '<p class="empty-state">I tuoi movimenti appariranno qui.</p>';
}

async function loadStaffData(client, isCurrent = () => true) {
  const [profilesResult, settingsResult, promotionsResult] = await Promise.all([
    client.from("profiles").select("id, full_name, email, points").order("full_name"),
    client.from("loyalty_settings").select("*").eq("id", true).single(),
    client.from("promotions")
      .select("id, title, discount_percent, customer_id, expires_at, active")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  if (profilesResult.error) throw profilesResult.error;
  if (settingsResult.error) throw settingsResult.error;
  if (promotionsResult.error) throw promotionsResult.error;
  if (!isCurrent()) return;

  const customers = profilesResult.data;
  const customerOptions = customers.map((customer) => (
    `<option value="${escapeHtml(customer.id)}">${escapeHtml(customer.full_name || customer.email)} · ${customer.points} pt</option>`
  )).join("");
  $("#points-customer").innerHTML = `<option value="">Seleziona un cliente</option>${customerOptions}`;
  $("#promotion-customer").innerHTML = `<option value="">Tutti i clienti</option>${customers.map((customer) => (
    `<option value="${escapeHtml(customer.id)}">${escapeHtml(customer.full_name || customer.email)}</option>`
  )).join("")}`;
  $("#staff-promotions").innerHTML = promotionsResult.data.length
    ? promotionsResult.data.map((promotion) => `
      <article class="staff-promo-row">
        <div>
          <strong>${escapeHtml(promotion.title)} · -${promotion.discount_percent}%</strong>
          <p>${promotion.active ? "Attiva" : "Disattivata"} · ${promotion.customer_id ? "Cliente selezionato" : "Tutti i clienti"}${promotion.expires_at ? ` · Scade il ${formatDate(promotion.expires_at)}` : ""}</p>
        </div>
        <button type="button" data-promotion-id="${escapeHtml(promotion.id)}" data-active="${promotion.active}">
          ${promotion.active ? "Disattiva" : "Riattiva"}
        </button>
      </article>`).join("")
    : '<p class="empty-state">Nessuna promozione creata.</p>';
  fillSettings(settingsResult.data);
}

async function showAccount(client, user, isCurrent = () => true) {
  clearMessage(authMessage);
  clearMessage(dashboardMessage);

  const [profileResult, settingsResult, promotionsResult, historyResult, staffResult] = await Promise.all([
    client.from("profiles").select("id, full_name, email, points, marketing_opt_in").eq("id", user.id).single(),
    client.from("loyalty_settings").select("*").eq("id", true).single(),
    client.from("promotions").select("id, title, description, discount_percent, expires_at")
      .eq("active", true).order("created_at", { ascending: false }),
    client.from("points_ledger").select("delta, reason, created_at")
      .eq("customer_id", user.id).order("created_at", { ascending: false }).limit(10),
    client.from("staff_users").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);

  const failedQuery = [profileResult, settingsResult, promotionsResult, historyResult, staffResult]
    .find((result) => result.error);
  if (failedQuery?.error) throw failedQuery.error;
  if (!isCurrent()) return;

  renderCustomer(profileResult.data, settingsResult.data, promotionsResult.data, historyResult.data);
  authPanel.hidden = true;
  dashboard.hidden = false;
  $("#staff-area").hidden = !staffResult.data;
  if (staffResult.data) await loadStaffData(client, isCurrent);
}

function addFormHandlers(client, getUser) {
  $("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await runForm(form, authMessage, async () => {
      const { error } = await client.auth.signInWithPassword({
        email: String(data.get("email")).trim(),
        password: String(data.get("password")),
      });
      if (error) throw error;
    });
  });

  $("#forgot-password").addEventListener("click", async () => {
    clearMessage(authMessage);
    const email = $("#login-email").value.trim();
    if (!email) {
      setMessage(authMessage, "Inserisci prima il tuo indirizzo email.", true);
      $("#login-email").focus();
      return;
    }
    const button = $("#forgot-password");
    button.disabled = true;
    try {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: location.href });
      if (error) throw error;
      setMessage(authMessage, "Se l'indirizzo è registrato, riceverai un link per reimpostare la password.");
    } catch (error) {
      setMessage(authMessage, error instanceof Error ? error.message : "Impossibile inviare il link di recupero.", true);
    } finally {
      button.disabled = false;
    }
  });

  $("#password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    await runForm(form, authMessage, async () => {
      const { error } = await client.auth.updateUser({ password: String(password) });
      if (error) throw error;
      history.replaceState(null, "", location.pathname);
      setMessage(authMessage, "Password impostata. Accesso effettuato.");
    });
  });

  $("#logout-button").addEventListener("click", async () => {
    const { error } = await client.auth.signOut();
    if (error) setMessage(dashboardMessage, error.message, true);
  });

  $("#invite-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#invite-message");
    const data = new FormData(form);
    await runForm(form, message, async () => {
      const { error } = await client.functions.invoke("invite-customer", {
        body: { full_name: String(data.get("full_name")).trim(), email: String(data.get("email")).trim() },
      });
      if (error) throw error;
      form.reset();
    }, "Invito inviato: il cliente riceverà un'email per attivare il proprio account.");
  });

  $("#points-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#points-message");
    await runForm(form, message, async () => {
      const { error } = await client.rpc("adjust_customer_points", {
        p_customer_id: $("#points-customer").value,
        p_delta: Number($("#points-delta").value),
        p_reason: $("#points-reason").value.trim(),
      });
      if (error) throw error;
      form.reset();
      await showAccount(client, getUser());
    }, "Saldo punti aggiornato e registrato nello storico.");
  });

  $("#preferences-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#preferences-message");
    await runForm(form, message, async () => {
      const { error } = await client.rpc("set_marketing_preference", {
        p_opt_in: $("#marketing-opt-in").checked,
      });
      if (error) throw error;
      await showAccount(client, getUser());
    }, "Preferenza aggiornata.");
  });

  $("#promotion-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#promotion-message");
    await runForm(form, message, async () => {
      const user = getUser();
      const expiryValue = $("#promotion-expiry").value;
      const { error } = await client.from("promotions").insert({
        title: $("#promotion-title").value.trim(),
        description: $("#promotion-description").value.trim(),
        discount_percent: Number($("#promotion-discount").value),
        customer_id: $("#promotion-customer").value || null,
        expires_at: expiryValue ? new Date(`${expiryValue}T23:59:59`).toISOString() : null,
        created_by: user.id,
      });
      if (error) throw error;
      form.reset();
      await showAccount(client, user);
    }, "Promozione pubblicata.");
  });

  $("#staff-promotions").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-promotion-id]");
    if (!button) return;
    const message = $("#promotion-message");
    const makeActive = button.dataset.active !== "true";
    button.disabled = true;
    try {
      const { error } = await client.from("promotions")
        .update({ active: makeActive })
        .eq("id", button.dataset.promotionId);
      if (error) throw error;
      await showAccount(client, getUser());
      setMessage(message, makeActive ? "Promozione riattivata." : "Promozione disattivata.");
    } catch (error) {
      setMessage(
        message,
        error instanceof Error ? error.message : "Impossibile aggiornare la promozione.",
        true,
      );
    } finally {
      button.disabled = false;
    }
  });

  $("#settings-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#settings-message");
    await runForm(form, message, async () => {
      const update = {
        euro_per_point: Number($("#setting-euro").value),
        silver_points: Number($("#setting-silver-points").value),
        silver_discount: Number($("#setting-silver-discount").value),
        gold_points: Number($("#setting-gold-points").value),
        gold_discount: Number($("#setting-gold-discount").value),
        platinum_points: Number($("#setting-platinum-points").value),
        platinum_discount: Number($("#setting-platinum-discount").value),
        updated_at: new Date().toISOString(),
      };
      if (!(update.silver_points < update.gold_points && update.gold_points < update.platinum_points)) {
        throw new Error("Le soglie devono essere in ordine crescente: Argento, Oro, Platinum.");
      }
      const { error } = await client.from("loyalty_settings").update(update).eq("id", true);
      if (error) throw error;
      await showAccount(client, getUser());
    }, "Regole del programma fedeltà salvate.");
  });
}

async function start() {
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      setMessage(
        authMessage,
        error instanceof Error
          ? `La versione installabile non è disponibile: ${error.message}`
          : "La registrazione della versione installabile non è riuscita.",
        true,
      );
    });
  }

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    setMessage(
      authMessage,
      "Area clienti non ancora configurata. Segui il README per collegare il progetto Supabase: fino ad allora non verranno richiesti né salvati dati.",
      true,
    );
    return;
  }

  $("#login-form").hidden = false;
  $("#forgot-password").hidden = false;
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  let activeUser = null;
  let handledAccessToken = null;
  let sessionVersion = 0;
  addFormHandlers(client, () => activeUser);

  const passwordLinkType = new URLSearchParams(location.hash.slice(1)).get("type");
  if (passwordLinkType === "invite" || passwordLinkType === "recovery") {
    $("#login-form").hidden = true;
    $("#forgot-password").hidden = true;
    $("#password-form").hidden = false;
  }

  async function handleSession(session) {
    activeUser = session?.user ?? null;
    if (!activeUser) {
      handledAccessToken = null;
      sessionVersion += 1;
      dashboard.hidden = true;
      authPanel.hidden = false;
      return;
    }

    if (session.access_token === handledAccessToken) return;
    handledAccessToken = session.access_token;
    const version = ++sessionVersion;
    dashboard.hidden = true;
    try {
      await showAccount(client, activeUser, () => version === sessionVersion);
    } catch (error) {
      if (version !== sessionVersion) return;
      dashboard.hidden = true;
      authPanel.hidden = false;
      setMessage(
        authMessage,
        error instanceof Error ? error.message : "Impossibile caricare l'area clienti.",
        true,
      );
    }
  }

  client.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => { void handleSession(session); }, 0);
  });

  const { data, error } = await client.auth.getSession();
  if (error) {
    setMessage(authMessage, error.message, true);
    return;
  }
  await handleSession(data.session);

}

start().catch((error) => {
  setMessage(
    authMessage,
    error instanceof Error ? error.message : "Avvio dell'area clienti non riuscito.",
    true,
  );
});
