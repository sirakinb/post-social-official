import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SignupSourceQuestion } from "./signup-source-question";

const answer = async () => {};

describe("SignupSourceQuestion", () => {
  it("asks one question in a box over the app, with the choices to pick from, and Send and Skip", () => {
    render(<SignupSourceQuestion answer={answer} />);
    const box = screen.getByRole("dialog", { name: "How did you hear about Post Social?" });
    expect(box).toHaveAttribute("aria-modal", "true");
    const choices = within(box).getAllByRole("radio");
    expect(choices.map((choice) => choice.closest("label")?.textContent)).toEqual([
      "TikTok", "Instagram", "YouTube", "X", "LinkedIn", "Facebook", "Threads", "Bluesky",
      "A friend or colleague", "Google", "ChatGPT", "Claude", "Another AI app", "Other",
    ]);
    for (const choice of choices) {
      expect(choice).toHaveAttribute("name", "source");
      expect(choice).toBeRequired();
      expect(choice).not.toBeChecked();
    }
    // Skip goes through without a choice, and says so to the server.
    const skip = within(box).getByRole("button", { name: "Skip" });
    expect(skip).toHaveAttribute("name", "skip");
    expect(skip).toHaveAttribute("formnovalidate");
    expect(skip).toBeEnabled();
  });

  it("sends only once something is picked", () => {
    render(<SignupSourceQuestion answer={answer} />);
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toHaveAttribute("type", "submit");
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Claude" }));
    expect(screen.getByRole("radio", { name: "Claude" })).toHaveAttribute("value", "claude");
    expect(send).toBeEnabled();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("makes Other say where: a text field opens, takes the cursor, and Send waits for it", () => {
    render(<SignupSourceQuestion answer={answer} />);
    const send = screen.getByRole("button", { name: "Send" });
    fireEvent.click(screen.getByRole("radio", { name: "Other" }));
    const typed = screen.getByRole("textbox", { name: "Where did you hear about Post Social?" });
    expect(typed).toHaveAttribute("name", "detail");
    expect(typed).toHaveAttribute("maxlength", "200");
    expect(typed).toBeRequired();
    expect(typed).toHaveFocus();
    expect(send).toBeDisabled();
    fireEvent.change(typed, { target: { value: "   " } });
    expect(send).toBeDisabled();
    fireEvent.change(typed, { target: { value: "a podcast" } });
    expect(send).toBeEnabled();
    // Picking something else puts the field away again.
    fireEvent.click(screen.getByRole("radio", { name: "Google" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(send).toBeEnabled();
  });

  it("makes Another AI app say which one, in the same field with its own question", () => {
    render(<SignupSourceQuestion answer={answer} />);
    const send = screen.getByRole("button", { name: "Send" });
    fireEvent.click(screen.getByRole("radio", { name: "Another AI app" }));
    const typed = screen.getByRole("textbox", { name: "Which AI app?" });
    expect(typed).toHaveAttribute("name", "detail");
    expect(typed).toHaveAttribute("placeholder", "Which one?");
    expect(typed).toBeRequired();
    expect(typed).toHaveFocus();
    expect(send).toBeDisabled();
    fireEvent.change(typed, { target: { value: "Perplexity" } });
    expect(send).toBeEnabled();
    // Other asks a different question, so the field starts empty again.
    fireEvent.click(screen.getByRole("radio", { name: "Other" }));
    expect(screen.getByRole("textbox", { name: "Where did you hear about Post Social?" })).toHaveValue("");
    expect(send).toBeDisabled();
  });

  it("sends the AI app that was named", async () => {
    const sent: Array<Record<string, FormDataEntryValue>> = [];
    render(<SignupSourceQuestion answer={async (formData) => void sent.push(Object.fromEntries(formData))} />);
    fireEvent.click(screen.getByRole("radio", { name: "Another AI app" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Perplexity" } });
    await act(async () => {
      fireEvent.submit(screen.getByRole("dialog"));
    });
    expect(sent).toEqual([{ source: "other_ai", detail: "Perplexity" }]);
  });

  it("sends what was picked and typed, then goes away", async () => {
    const sent: Array<Record<string, FormDataEntryValue>> = [];
    render(<SignupSourceQuestion answer={async (formData) => void sent.push(Object.fromEntries(formData))} />);
    fireEvent.click(screen.getByRole("radio", { name: "Other" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "a podcast" } });
    await act(async () => {
      fireEvent.submit(screen.getByRole("dialog"));
    });
    expect(sent).toEqual([{ source: "other", detail: "a podcast" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is put away by Escape without answering", () => {
    const sent: FormData[] = [];
    render(<SignupSourceQuestion answer={async (formData) => void sent.push(formData)} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent).toEqual([]);
  });
});
