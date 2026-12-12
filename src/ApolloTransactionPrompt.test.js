import { act, fireEvent, render, screen, within } from "@testing-library/react";
import ApolloTransactionPrompt from "./ApolloTransactionPrompt";
import Balance from "./Balance";
import DesktopDashboard from "./desktop/DesktopDashboard";
import { useProfile } from "./ProfileSession";

jest.mock("./Construction3D", () => () => null);
jest.mock("./Users", () => () => null);
jest.mock("./ProfileSession", () => ({ ...jest.requireActual("./ProfileSession"), useProfile: jest.fn() }));

const event = {
  message_hash: "sms-latest", sms_received_at: "2026-10-09T08:30:00Z",
  transaction_date: "09/10/26 11:30", transaction_type: "withdrawal", amount: "1200.50",
  raw_reference: "FT26282TEST", narrative: "Materials",
  receipt_url: "https://cs.bankofabyssinia.com/slip/?trx=FT26282TEST41349"
};
const personOptions = [{ value: "mihret", label: "Mihret" }];
const profile = { username: "dawit", apollo_access: true, interest_access: true };
const readHistory = jest.fn();
const response = data => ({ ok: true, text: async () => JSON.stringify(data) });
const originalFetch = global.fetch;
const props = {
  balance: 1000, transactions: [], currentPath: "/balance", navigate: jest.fn(), personOptions,
  boaSmsState: {
    current_balance: 1250, latest_withdrawal_amount: 1200.5,
    dashen: { current_balance: 179.17, events: [
      { id: "1", bank: "dashen", sms_received_at: event.sms_received_at, transaction_type: "withdrawal", amount: 5080, balance_after: 179.17 }
    ] }
  }
};
beforeEach(() => {
  localStorage.clear();
  readHistory.mockReset().mockResolvedValue({ latest: event });
  useProfile.mockReturnValue({ profile, readHistory });
  global.fetch = jest.fn().mockResolvedValue(response([]));
});
afterEach(() => { global.fetch = originalFetch; localStorage.clear(); });

const open = async (onAdded = jest.fn()) => {
  const view = render(<ApolloTransactionPrompt enabled requestId={1} personOptions={personOptions} onAdded={onAdded} />);
  await screen.findByRole("dialog", { name: "Latest transaction" });
  return view;
};
const choose = () => fireEvent.change(screen.getByLabelText("Person"), { target: { value: "mihret" } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

test("BOA import requires an enabled request and rechecks the ledger before saving", async () => {
  const onAdded = jest.fn();
  const view = render(<ApolloTransactionPrompt requestId={1} />);
  expect(readHistory).not.toHaveBeenCalled();
  view.rerender(<ApolloTransactionPrompt enabled requestId={1} personOptions={personOptions} onAdded={onAdded} />);
  await screen.findByText("ETB 1,200");
  expect(screen.getByRole("button", { name: "Add transaction" })).toBeDisabled();
  choose();
  const transaction = { id: 8, reference: event.raw_reference };
  fetch.mockResolvedValueOnce(response([])).mockResolvedValueOnce(response(transaction));
  await act(async () => save());
  expect(readHistory.mock.calls).toEqual([["dawit"], ["dawit"]]);
  expect(fetch.mock.calls[2][0]).toMatch(/\/transactions$/);
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ amount: "1200.50", date: event.transaction_date,
    reference: event.raw_reference, narrative: "Materials", receipt_url: event.receipt_url, is_withdraw: true, person: "mihret" });
  expect(onAdded).toHaveBeenCalledWith(transaction);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test.each([{ reference: event.raw_reference }, { source_sms_hash: event.message_hash }])("matches a saved BOA transaction by %o", async row => {
  fetch.mockResolvedValueOnce(response([row]));
  render(<ApolloTransactionPrompt enabled requestId={1} />);
  await screen.findByText("Your latest SMS is already saved.");
  expect(screen.queryByRole("button", { name: "Add transaction" })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("Later allows another explicit check", async () => {
  const view = await open();
  fireEvent.click(screen.getByRole("button", { name: "Later" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  view.rerender(<ApolloTransactionPrompt enabled requestId={2} />);
  await screen.findByRole("dialog", { name: "Latest transaction" });
  expect(readHistory).toHaveBeenCalledTimes(2);
});

test("closing a pending check prevents a late popup", async () => {
  let resolve;
  fetch.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  render(<ApolloTransactionPrompt enabled requestId={1} />);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => { resolve(response([])); });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("empty BOA history does not offer a Dashen alert for import and allows retry", async () => {
  readHistory.mockResolvedValueOnce({ latest: null, dashen: props.boaSmsState.dashen });
  render(<ApolloTransactionPrompt enabled requestId={1} />);
  await screen.findByText("No recent SMS");
  readHistory.mockRejectedValueOnce(new Error("Service unavailable"));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
});

test("a newer SMS prevents saving a stale transaction", async () => {
  const onAdded = jest.fn();
  await open(onAdded);
  choose();
  readHistory.mockResolvedValueOnce({ latest: { ...event, message_hash: "new" } });
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent("A newer BOA SMS");
  expect(onAdded).not.toHaveBeenCalled();
  expect(fetch.mock.calls.every(([, init]) => init.method !== "POST")).toBe(true);
});

test.each([Balance, DesktopDashboard])("Dawit checks BOA from the primary account on %p", async Component => {
  render(<Component {...props} />);
  const live = within(screen.getByRole("region", { name: "BOA SMS balance" }));
  expect(live.queryByText(/1,250/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show account values" }));
  expect(live.getByText(/1,250.00/)).toBeInTheDocument();
  expect(live.queryByText(/179.17/)).not.toBeInTheDocument();
  fireEvent.click(live.getByRole("button", { name: "Check latest BOA SMS" }));
  await screen.findByRole("dialog", { name: "Latest transaction" });
  expect(screen.getByAltText("Bank of Abyssinia")).toBeInTheDocument();
});

test("Dashen has separate history, no BOA comparison or interest, and leaves primary interest intact", () => {
  const { container } = render(<Balance {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Show account values" }));
  expect(screen.getByText("Surplus")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Interest" })).toBeInTheDocument();
  const rail = container.querySelector(".balance-card-rail");
  Array.from(rail.children).forEach((slide, i) => Object.defineProperty(slide, "offsetLeft", { value: i * 300 }));
  fireEvent.scroll(rail, { target: { scrollLeft: 600 } });
  expect(screen.queryByRole("button", { name: "Interest" })).not.toBeInTheDocument();
  expect(screen.queryByText("Surplus")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Check latest BOA SMS")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "179.17" })).toBeInTheDocument();
  expect(within(screen.getByLabelText("SMS history")).getByText("ETB 5,080.00")).toBeInTheDocument();
});

test("desktop Dashen reveals only its own amounts", () => {
  render(<DesktopDashboard {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Show Dashen balance" }));
  expect(screen.getByText("ETB 179.17")).toBeInTheDocument();
  expect(within(screen.getByLabelText("SMS history")).getByText("ETB 5,080.00")).toBeInTheDocument();
  expect(screen.queryByText(/1,250.00/)).not.toBeInTheDocument();
});
