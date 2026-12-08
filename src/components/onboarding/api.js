export async function api(action, body = {}, token, challenge) {
  const response = await fetch(`/api/automation/${action}`, {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: {
      "Content-Type": "application/json",
      ...(challenge ? { "X-Turnstile-Token": challenge } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(
      "Le parcours en ligne est indisponible. Pour démarrer votre projet, utilisez le formulaire sur https://flex-web.fr/contact/.",
    );
  }
  if (!response.ok) {
    const detail = data.fields
      ? Object.values(data.fields).flat().join(" ")
      : "";
    throw new Error(
      detail || data.error || "La demande n’a pas pu être enregistrée.",
    );
  }
  return data;
}
export const money = (cents) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
export function createIdentity() {
  return {
    requestKey: crypto.randomUUID(),
    accessToken: [...crypto.getRandomValues(new Uint8Array(32))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(""),
  };
}
export function saveToken(token) {
  try {
    sessionStorage.setItem("flexweb-project", token);
  } catch {
    /* The fragment remains a fallback. */
  }
}
export function readToken() {
  try {
    return sessionStorage.getItem("flexweb-project") || "";
  } catch {
    return "";
  }
}
