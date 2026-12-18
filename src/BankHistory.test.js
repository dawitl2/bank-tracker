import { act, fireEvent, render, screen, within } from "@testing-library/react";
import App from "./App";
import BankHistory from "./BankHistory";
import { useProfile } from "./ProfileSession";

jest.mock("./ProfileSession", () => ({ ...jest.requireActual("./ProfileSession"), useProfile: jest.fn() }));
const events = ["2026-02-10","2026-02-10","2026-02-09","2026-01-10"].map((day, index) => ({
  id: String(index+1), bank: "bank_of_abyssinia", sms_received_at: day + "T10:00:00Z",
  transaction_type: "deposit", amount: index+1, balance_after: 200
}));
const mixed = [...events, { ...events[0], id: "5", bank: "cbe", amount: 99 }];
const originalWidth = window.innerWidth;
const originalFetch = global.fetch;
test("Enku credits for Dawit total each card and month before ranges, counting fees once", () => {
  useProfile.mockReturnValue({ profile: { username: "dawit" } });
  const rows = [
    { ...events[0], amount: "10.25" },
    { ...events[1], transaction_type: "withdrawal", amount: 3, fee: "0.10", manual: true },
    { ...events[2], transaction_type: "withdrawal", amount: "2.20", net_change: true },
    { ...events[0], id: "fourth", amount: 0.15 },
    { ...events[0], id: "opening", transaction_type: "balance", amount: null, balance_after: 0 },
    events[3], mixed[4]
  ];
  render(<BankHistory owner="enku" bank="bank_of_abyssinia" events={rows} />);
  fireEvent.click(screen.getByRole("button", {name:"Credits"}));
  expect(screen.getAllByRole("definition").map(d => d.textContent)).toEqual([
    "10.40", "5.30", "200.00", "0.00", "4.00", "0.00", "200.00", "200.00"
  ]);
});
test("Enku credits show the full monthly balance range for just this card, including zero", () => {
  useProfile.mockReturnValue({profile:{username:"enku"}});
  const rows = [
    ...[50, 40, "1200.60", 0, null].map((balance_after, i) => ({
      ...events[0], id:String(i), balance_after, amount:9999, transaction_type:"withdrawal"
    })),
    {...events[3], id:"earlier", balance_after:42},
    {...events[0], id:"last-year", sms_received_at:"2025-02-10T10:00:00Z", balance_after:1},
    {...events[0], id:"oldest", sms_received_at:"2025-01-10T10:00:00Z", balance_after:9},
    {...events[0], id:"different", bank:"cbe", balance_after:5000}
  ];
  const {rerender} = render(<BankHistory owner="enku" bank="bank_of_abyssinia" events={rows} />);
  fireEvent.click(screen.getByRole("button", {name:"Credits"}));
  expect(screen.getAllByRole("heading").map(h => h.textContent)).toEqual(["February 2026","January 2026","February 2025"]);
  expect(screen.getAllByRole("definition").map(d => d.textContent)).toEqual(["1,200.60","0.00","42.00","42.00","1.00","1.00"]);
  expect(screen.queryByText("Show all transactions")).toBeNull();
  expect(screen.queryByText("Withdrawal")).toBeNull();
  fireEvent.click(screen.getByText("Show all months"));
  expect(screen.getByText("January 2025")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Recent transactions"}));
  expect(screen.getAllByText("Withdrawal")).toHaveLength(3);
  rerender(<BankHistory owner="yiss" bank="bank_of_abyssinia" events={rows} />);
  expect(screen.queryByText("Credits")).toBeNull();
});
afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
  window.innerWidth = originalWidth;
  global.fetch = originalFetch;
});
test.each([["yiss","bank_of_abyssinia"],["dawit","apollo"]])("%s can select month, day and single rows with confirmation", async (owner,bank) => {
  const removeHistory = jest.fn(async () => 2);
  useProfile.mockReturnValue({ profile:{username:owner}, removeHistory });
  const confirm = jest.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValue(true);
  render(<BankHistory owner={owner} bank={bank} events={owner === "dawit" ? events : mixed} />);
  expect(screen.queryByText("ETB 99.00")).toBeNull();
  fireEvent.click(screen.getByText("Select"));
  fireEvent.click(screen.getByText("February 2026"));
  expect(screen.getByText(/Delete selected \(3\)/)).toBeEnabled();
  fireEvent.click(screen.getByText(/Tue, 10 Feb/));
  fireEvent.click(screen.getByText("ETB 1.00"));
  const remove = screen.getByText(/Delete selected \(2\)/);
  fireEvent.click(remove);
  expect(removeHistory).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(remove));
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(removeHistory).toHaveBeenCalledWith(owner,bank,["3","1"]);
  expect(screen.queryByText("ETB 1.00")).toBeNull();
  expect(screen.getByText("ETB 2.00")).toBeInTheDocument();
});
test.each([390,1280])("Yiss opens only her cards at %i px and Dawit can view both profiles", async width => {
  window.innerWidth = width;
  window.scrollTo = jest.fn();
  global.fetch = jest.fn(async () => ({ok:true,json:async()=>[]}));
  window.history.replaceState({}, "", "/transactions");
  const readHistory = jest.fn(async owner => owner === "dawit" ? { events:[] } : ({
    events:mixed, balances:[{ bank:"cbe",currency:"ETB",amount_minor:31234,observed_at:"2026-02-10T10:00:00Z" }]
  }));
  const context = { profile:{username:"yiss"}, readEnkuFayda:jest.fn(), readHistory, removeHistory:jest.fn(), checking:false };
  useProfile.mockReturnValue(context);
  const app = await act(async () => render(<App />));
  expect(window.location.pathname).toBe("/balance");
  expect(screen.queryByRole("group",{name:"Balance accounts"})).toBeNull();
  expect(screen.getByAltText("Commercial Bank of Ethiopia card")).toHaveAttribute("src","/cards/enku/cbe.webp");
  expect(screen.getByAltText("Bank of Abyssinia card")).toHaveAttribute("src","/cards/enku/bank-of-abyssinia.webp");
  expect(screen.queryByAltText("Dashen Bank card")).toBeNull();
  const checkBlankTemplate = () => {
    const overview = within(screen.getByRole("region", { name:"Balance overview" }));
    expect(overview.getByAltText("Fayda card specimen")).toHaveAttribute("src","/cards/enku/fayda-specimen.webp");
    expect(overview.queryByAltText("Profile photo")).toBeNull();
    expect(overview.queryByLabelText("Full name")).toBeNull();
    expect(overview.queryByLabelText("Date of birth")).toBeNull();
    expect(context.readEnkuFayda).not.toHaveBeenCalled();
  };
  checkBlankTemplate();
  expect(screen.getByText("ETB 1.00")).toBeInTheDocument();
  expect(screen.getByText("Select")).toBeInTheDocument();
  expect(readHistory).toHaveBeenCalledWith("yiss");
  expect(global.fetch).not.toHaveBeenCalled();
  app.unmount();
  useProfile.mockReturnValue({...context,profile:{username:"dawit",apollo_access:true}});
  await act(async () => render(<App />));
  const menu=within(screen.getByRole("group",{name:"Balance accounts"}));
  fireEvent.click(menu.getByRole("button",{name:"Dawit"}));
  expect(menu.getByRole("button",{name:"Enku Atnafu"})).toBeInTheDocument();
  await act(async () => fireEvent.click(menu.getByRole("button",{name:"Yiss"})));
  checkBlankTemplate();
  expect(screen.getByText("ETB 1.00")).toBeInTheDocument();
  expect(screen.queryByText("Select")).toBeNull();
  if (width === 1280) {
    fireEvent.click(screen.getByRole("button",{name:"Select Commercial Bank of Ethiopia"}));
    expect(screen.getByText("ETB 99.00")).toBeInTheDocument();
    expect(screen.queryByText("ETB 1.00")).toBeNull();
  }
});

test("a background refresh keeps selected Dashen entries and excludes new deliveries", async () => {
  jest.useFakeTimers();
  try {
    window.innerWidth = 1280;
    window.history.replaceState({}, "", "/balance");
    window.scrollTo = jest.fn();
    global.fetch = jest.fn(async () => ({ok:true,json:async()=>[]}));
    const dashen = events.map(row => ({...row, bank:"dashen"}));
    const readHistory = jest.fn(async () => ({events:[],state:{current_balance:50},
      dashen:{events:[...dashen],current_balance:200}}));
    useProfile.mockReturnValue({profile:{username:"dawit",apollo_access:true}, checking:false, readHistory, removeHistory:jest.fn()});
    await act(async () => render(<App />));
    fireEvent.click(screen.getByRole("button",{name:"Show Dashen balance"}));
    fireEvent.click(screen.getByText("Select"));
    fireEvent.click(screen.getByText("February 2026"));
    dashen.unshift({...dashen[0],id:"99",amount:700});
    await act(async () => jest.advanceTimersByTime(15000));
    expect(within(screen.getByRole("region", {name:"SMS history"})).getByText("ETB 700.00")).toBeInTheDocument();
    expect(screen.getByText(/Delete selected \(3\)/)).toBeEnabled();
    expect(screen.getByRole("checkbox",{name:"February 2026"})).toBePartiallyChecked();
  } finally { jest.useRealTimers(); }
});

test.each([390,1280])("Enku's card history separates reported amounts from net changes at %i px", async width => {
  window.innerWidth = width;
  window.scrollTo = jest.fn();
  global.fetch = jest.fn(async () => ({ok:true,json:async()=>[]}));
  window.history.replaceState({}, "", "/balance");
  const history = [
    {...events[0], id:"1", amount:25, fee:1.25, manual:true, transaction_type:"withdrawal"},
    {...events[1], id:"2", net_change:true, amount:28},
    {...events[2], id:"3", bank:"cbe", amount:42, net_change:true,transaction_type:"withdrawal"}
  ];
  const readEnkuBalances = jest.fn(async () => ({events:history, balances:[
    {bank:"bank_of_abyssinia", currency:"ETB", amount_minor:20000, observed_at:events[0].sms_received_at}
  ]}));
  useProfile.mockReturnValue({profile:{username:"enku"}, checking:false, readEnkuBalances, removeHistory:jest.fn()});
  await act(async () => render(<App />));
  const primary = width === 390 ? screen : within(screen.getByRole("article",{name:"Bank of Abyssinia"}));
  expect(primary.getByText("Fees · 1.25")).toBeInTheDocument();
  expect(primary.getByText(/Recorded manually/)).toBeInTheDocument();
  expect(primary.getByText("Net increase")).toBeInTheDocument();
  expect(primary.queryByText("ETB 42.00")).toBeNull();
  expect(primary.queryByText("Select")).toBeNull();
  if (width === 1280) {
    const cbe = within(screen.getByRole("article",{name:"Commercial Bank of Ethiopia"}));
    expect(cbe.getByText("Net decrease")).toBeInTheDocument();
  }
  fireEvent.click(primary.getByRole("button",{name:"Hide account values"}));
  expect(primary.queryByText("ETB 25.00")).toBeNull();
});

test("Enku's cards preview three transactions and can expand and collapse independently of other profiles", () => {
  useProfile.mockReturnValue({profile:{username:"dawit"}});
  const rows = Array.from({length:7},(_,i)=>({...events[0],id:String(i),amount:i+1}));
  const { rerender } = render(<BankHistory owner="enku" bank="bank_of_abyssinia" events={rows} />);
  expect(screen.getByText("ETB 3.00")).toBeInTheDocument();
  expect(screen.queryByText("ETB 4.00")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Show all transactions"}));
  expect(screen.getByText("ETB 7.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Show fewer"}));
  expect(screen.queryByText("ETB 4.00")).toBeNull();
  rerender(<BankHistory owner="enku" bank="bank_of_abyssinia" events={rows.slice(0,3)} />);
  expect(screen.queryByText("Show all transactions")).toBeNull();
  rerender(<BankHistory owner="yiss" bank="bank_of_abyssinia" events={rows} />);
  expect(screen.getByText("ETB 7.00")).toBeInTheDocument();
});
