import React from "react";
import {render, screen, fireEvent, waitFor} from "@testing-library/react";
import AnnouncementDeliveryStatus from "./AnnouncementDeliveryStatus";
const feed = (revision, title) => ({schemaVersion: 1, revision, announcements: title ? [{id: "one", title, message: "Test notice", severity: "critical", startsAt: "2000-01-01T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z"}] : []});
const response = payload => ({ok: true, json: async () => payload});

test("delivery check remains independent when the administrative API fails", async () => {
  const client = {active: jest.fn().mockRejectedValue(new Error("offline"))};
  const fetcher = jest.fn().mockResolvedValue(response(feed(4, "Emergency advisory")));
  render(<AnnouncementDeliveryStatus client={client} fetcher={fetcher}/>);
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", {name: "Check delivery"}));
  await screen.findByText("Emergency advisory");
  expect(screen.getByText(/Unavailable or invalid at last check/)).toBeInTheDocument();
  expect(screen.getByText(/Last accepted revision 4/)).toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledWith("/operational/announcements.json", expect.objectContaining({credentials: "omit", cache: "no-store"}));
});

test("an older emergency revision is not presented as a successful current check", async () => {
  const client = {active: jest.fn().mockResolvedValue({announcements: []})};
  const fetcher = jest.fn().mockResolvedValueOnce(response(feed(4, "Current notice"))).mockResolvedValueOnce(response(feed(3, "Old notice")));
  render(<AnnouncementDeliveryStatus client={client} fetcher={fetcher}/>);
  const check = () => screen.getByRole("button", {name: "Check delivery"});
  fireEvent.click(check()); await screen.findByText("Current notice"); await waitFor(() => expect(check()).toBeEnabled());
  fireEvent.click(check()); await screen.findByText(/Unavailable or invalid at last check/);
  expect(screen.queryByText("Old notice")).not.toBeInTheDocument();
  expect(screen.queryByText("Current notice")).not.toBeInTheDocument();
});


test("delivery icons distinguish unchecked, available and unavailable without replacing text", async () => {
  const client = {active: jest.fn().mockResolvedValue({announcements: []})};
  const fetcher = jest.fn().mockRejectedValue(new Error("offline"));
  const {container} = render(<AnnouncementDeliveryStatus client={client} fetcher={fetcher}/>);
  expect(container.querySelectorAll(".announcement-feed-icon--unchecked")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", {name: "Check delivery"}));
  await screen.findByText(/Unavailable or invalid at last check/);
  await screen.findByText(/Available at last check/);
  expect(container.querySelectorAll(".announcement-feed-icon--available")).toHaveLength(1);
  expect(container.querySelectorAll(".announcement-feed-icon--unavailable")).toHaveLength(1);
  expect(container.querySelector(".announcement-feed-icon--available")).toHaveAttribute("aria-hidden", "true");
});
