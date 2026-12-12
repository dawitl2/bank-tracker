import { fireEvent, render, screen } from "@testing-library/react";
import { InterestSummary, MonthlySummary } from "./BalanceInsights";
import { PeopleDirectory, PersonPayments, PersonSummary } from "./PeopleInsights";

test("cash flow keeps earlier months accessible and distinguishes net from deposits", () => {
  const months = Array.from({length: 7}, (_, i) => ({
    key: "2026-0" + (7-i), Deposit: 2000+i, Withdraw: 300, count: 3, peopleCount: 2
  }));
  render(<MonthlySummary months={months} />);
  expect(screen.getByText("+1,700")).toBeInTheDocument();
  expect(screen.queryByText("January 2026")).toBeNull();
  fireEvent.click(screen.getByRole("button", {name: "All months"}));
  expect(screen.getByText("January 2026")).toBeVisible();
});

test("hidden interest values remain masked inside the calculation details", () => {
  const data = {monthLabel:"June 2026", minimumBalance:1540, monthOpeningBalance:1640,
    annualRate:.07, taxRate:.05, elapsedDays:10, monthDays:30, remainingDays:20,
    netMonthEstimate:123, grossMonthEstimate:135, remainingEstimate:82};
  const toggle = jest.fn();
  const view = render(<InterestSummary data={data} visible={false} unlocked onToggle={toggle} />);
  fireEvent.click(screen.getByText("How it’s calculated"));
  expect(screen.queryByText(/1,540|1,640|123|135/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name:"Show credit interest values" }));
  expect(toggle).toHaveBeenCalledTimes(1);
  view.rerender(<InterestSummary data={data} visible unlocked onToggle={toggle} />);
  expect(screen.getByText("1,540 ETB")).toBeVisible();
  expect(screen.getByText("135 ETB")).toBeVisible();
});

test("the directory opens a person and keeps payment actions attached to the correct entry", () => {
  const open = jest.fn(), edit = jest.fn();
  const user = {id:"test",name:"Example",role:"Family",txCount:1,spent:120};
  const tx = {id:17,amount:120,is_custom:true,narrative:"Parking",date:"12/12/26",reference:"ABCD"};
  const view = render(<PeopleDirectory users={[user]} total={120} onSelect={open} />);
  fireEvent.click(screen.getByRole("button", {name:/Example/}));
  expect(open).toHaveBeenCalledWith("test");
  view.rerender(<><PersonSummary user={user} data={{totalSpent:120,totalReceived:0,avgTransaction:120,netFlow:-120,allTransactions:[tx]}} />
    <PersonPayments rows={[tx]} onEdit={edit} /></>);
  expect(screen.getByText("ABCD")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"Edit"}));
  expect(edit).toHaveBeenCalledWith(tx);
});
