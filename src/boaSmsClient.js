import { decodeSmsEvent, matchesSmsTransaction, receiptLink } from "./boaSmsImport";

export const API_URL = process.env.REACT_APP_API_URL || "https://bank-backend-anhp.onrender.com";
export async function readJsonResponse(response, message) {
  let data;
  try { data = JSON.parse(await response.text()); }
  catch { throw new Error(message); }
  if (!response.ok) throw new Error(message);
  return data;
}

export async function checkLatestSms(signal, readHistory) {
  const [snapshot, transactions] = await Promise.all([
    readHistory("dawit"),
    fetch(`${API_URL}/transactions`, { headers: { Accept: "application/json" }, cache: "no-store", signal })
      .then(response => readJsonResponse(response, "Could not load saved transactions. Please try again."))
  ]);
  if (!snapshot || !Array.isArray(transactions)) throw new Error("Could not compare transactions. Please try again.");
  const event = decodeSmsEvent(snapshot.latest);
  if (!event) return { event: null, transaction: null, already_added: false };
  const link = receiptLink(event.receipt_url);
  if (link && (!event.raw_reference || !event.transaction_date || !event.narrative)) {
    try {
      const response = await fetch(`/api/boa-receipt?kind=details&trx=${encodeURIComponent(new URL(link).searchParams.get("trx"))}`, { signal });
      const { data } = await readJsonResponse(response, "Bank receipt unavailable");
      // The bank validates this exact receipt token. SMS debits can include
      // fees, so a different transferred amount must not hide its reference.
      const bankReference = data?.["Transaction Reference"];
      if (!event.raw_reference && typeof bankReference === "string" && new URL(link).searchParams.get("trx").startsWith(bankReference)) {
        event.raw_reference = bankReference;
      }
      if (data && (!event.raw_reference || event.raw_reference === data["Transaction Reference"]) && Number(event.amount) === Number(data["Transferred Amount"])) {
        event.raw_reference = event.raw_reference || data["Transaction Reference"];
        event.transaction_date = event.transaction_date || data["Transaction Date"];
        event.narrative = event.narrative || data.Narrative || data.Description || null;
      }
    } catch { /* Known SMS fields remain usable when the receipt is unavailable. */ }
  }
  const transaction = transactions.find(row => matchesSmsTransaction(event, row)) || null;
  return { event, transaction, already_added: Boolean(transaction) };
}
