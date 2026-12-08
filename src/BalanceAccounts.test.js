import { act, fireEvent, render, screen, within } from "@testing-library/react";
import App from "./App";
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

test("mobile lands on Balance and switches from Dawit to Enku's two cards", async () => {
  window.innerWidth = 390;
  await act(async () => render(<App />));

  expect(screen.getByRole("button", { name: "Balance" })).toHaveAttribute("aria-current", "page");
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
