import { act, fireEvent, render, screen, within } from "@testing-library/react";
import App from "./App";
import { ProfilePhoto } from "./AccountSettings";
import { useProfile } from "./ProfileSession";

jest.mock("./ProfileSession", () => ({
  ...jest.requireActual("./ProfileSession"),
  useProfile: jest.fn(),
}));

const originalFetch = global.fetch;
const originalWidth = window.innerWidth;

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  window.scrollTo = jest.fn();
  localStorage.setItem("authenticated", "true");
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => [] }));
  useProfile.mockReturnValue({ profile: null, checking: false });
});

afterEach(() => {
  global.fetch = originalFetch;
  window.innerWidth = originalWidth;
  localStorage.clear();
});

const accountOptions = () => within(screen.getByRole("group", { name: "Balance accounts" })).getAllByRole("button");

test("Yiss has a profile photo without a signed-in profile", () => {
  render(<ProfilePhoto personId="yiss" name="Yiss" />);
  expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", "/profiles/yiss.jpg");
});

test("mobile lands on Balance and switches from Dawit to Enku's two cards", async () => {
  window.innerWidth = 390;
  await act(async () => render(<App />));

  expect(screen.getByRole("button", { name: "Balance" })).toHaveAttribute("aria-current", "page");
  const navigation = screen.getByRole("navigation", { name: "Main navigation" });
  expect(within(navigation).getAllByRole("button").slice(0, 2).map(button => button.textContent))
    .toEqual(["Balance", "Transactions"]);
  const [dawit, enku] = accountOptions();
  expect(dawit).toHaveTextContent("Dawit");
  expect(dawit).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByAltText("Apollo bank card")).toBeInTheDocument();

  fireEvent.click(enku);
  expect(enku).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("300.00")).toBeInTheDocument();
  expect(screen.getByAltText("Telebirr card")).toBeInTheDocument();
  expect(screen.queryByAltText("Apollo bank card")).not.toBeInTheDocument();
  expect(screen.queryByText("Bank Account Number")).not.toBeInTheDocument();

  fireEvent.click(dawit);
  expect(screen.getByAltText("Apollo bank card")).toBeInTheDocument();
});

test("mobile headers follow the page and the theme survives reopening", async () => {
  window.innerWidth = 390;
  const view = await act(async () => render(<App />));
  expect(screen.queryByRole("banner")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Transactions" }));
  const transactionHeader = screen.getByRole("banner");
  expect(within(transactionHeader).getByAltText("Bank of Abyssinia")).toBeInTheDocument();
  expect(within(transactionHeader).getByText("Dawit")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Construction" }));
  expect(within(screen.getByRole("banner")).getByText("Enku Atnafu")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
  expect(document.documentElement).toHaveAttribute("data-app-theme", "dark");
  view.unmount();
  await act(async () => render(<App />));
  expect(document.documentElement).toHaveAttribute("data-app-theme", "dark");
  fireEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
  expect(document.documentElement).toHaveAttribute("data-app-theme", "light");
});

test("desktop puts signed-in Enku first and shows both mock balances", async () => {
  window.innerWidth = 1280;
  localStorage.removeItem("authenticated");
  useProfile.mockReturnValue({ profile: { username: "enku", name: "Enku Atnafu" }, checking: false });
  await act(async () => render(<App />));

  const [enku, dawit] = accountOptions();
  expect(enku).toHaveTextContent("Enku Atnafu");
  expect(within(enku).getByAltText("Profile photo")).toHaveAttribute("src", "/profiles/enku.jpg");
  expect(enku).toHaveAttribute("aria-pressed", "true");
  expect(screen.getAllByText("ETB 300.00")).toHaveLength(2);
  expect(screen.queryByText("Live Bank State (Apollo)")).not.toBeInTheDocument();

  fireEvent.click(dawit);
  expect(screen.getByText("Live Bank State (Apollo)")).toBeInTheDocument();
});
