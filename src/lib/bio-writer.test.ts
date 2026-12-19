import { describe, expect, it } from "vitest";
import { BIO_FIELD_MAX, bioLength, writeBios } from "./bio-writer";

const full = { role: "Wedding photographer", audience: "couples in Austin", proof: "200+ weddings since 2019", action: "Book a free call below" };

describe("writeBios", () => {
  it("arranges the answers into six different bios, each inside the limit", () => {
    const bios = writeBios(full, 150);
    expect(bios.map((bio) => bio.style)).toEqual(["Stacked lines", "One sentence each", "Divided", "Proof first", "Lowercase", "Short"]);
    expect(new Set(bios.map((bio) => bio.text)).size).toBe(6);
    for (const bio of bios) {
      expect(bio.length).toBe(bioLength(bio.text));
      expect(bio.length).toBeLessThanOrEqual(150);
      expect(bio.shortened).toBe(false);
    }
    expect(bios[0].text).toBe("Wedding photographer\nFor couples in Austin\n200+ weddings since 2019\nBook a free call below");
    expect(bios[1].text).toBe("Wedding photographer for couples in Austin. 200+ weddings since 2019. Book a free call below.");
    expect(bios[2].text).toBe("Wedding photographer | couples in Austin | 200+ weddings since 2019\nBook a free call below");
    expect(bios[3].text).toBe("200+ weddings since 2019\nWedding photographer for couples in Austin\nBook a free call below");
    expect(bios[4].text).toBe("wedding photographer · couples in austin · 200+ weddings since 2019\nbook a free call below");
    expect(bios[5].text).toBe("Wedding photographer\nBook a free call below");
  });

  it("writes nothing without the one required answer", () => {
    expect(writeBios({ role: "   " }, 150)).toEqual([]);
  });

  it("works from the one required answer alone, with no repeats", () => {
    const bios = writeBios({ role: "Wedding photographer" }, 150);
    expect(bios.map((bio) => bio.text)).toEqual(["Wedding photographer", "Wedding photographer.", "wedding photographer"]);
  });

  it("tidies the answers: extra spaces, a closing full stop and a leading \"for\" go", () => {
    const [stacked, sentence] = writeBios({ role: "  Wedding   photographer. ", audience: "for couples in Austin,", action: "Book now!" }, 150);
    expect(stacked.text).toBe("Wedding photographer\nFor couples in Austin\nBook now!");
    expect(sentence.text).toBe("Wedding photographer for couples in Austin. Book now!");
  });

  it("fits the limit even when every answer is as long as it may be, with emoji", () => {
    const longest = { role: "r".repeat(60), audience: "a".repeat(60), proof: "p".repeat(60), action: "c".repeat(60), emoji: true };
    const bios = writeBios(longest, 150);
    expect(bios.length).toBeGreaterThanOrEqual(5);
    for (const bio of bios) expect(bio.length).toBeLessThanOrEqual(150);
    // Answers are cut at their own maximum, so nothing longer ever reaches a bio.
    expect(bios[1].text).toContain("r".repeat(BIO_FIELD_MAX.role));
    expect(bios[1].text).not.toContain("r".repeat(BIO_FIELD_MAX.role + 1));
    // The emoji version is 12 characters too long, so the stacked bio comes back without emoji.
    expect(bios[0].text.startsWith("r")).toBe(true);
    expect(bios[0].shortened).toBe(false);
  });

  it("adds emoji only when asked, and counts each as two characters", () => {
    expect(writeBios(full, 150).some((bio) => /\p{Extended_Pictographic}/u.test(bio.text))).toBe(false);
    const [stacked] = writeBios({ ...full, emoji: true }, 150);
    expect(stacked.text).toBe("✨ Wedding photographer\n🤝 For couples in Austin\n🏆 200+ weddings since 2019\n👇 Book a free call below");
    expect(stacked.length).toBe(writeBios(full, 150)[0].length + 12);
  });

  it("writes one-line versions for a platform that shows the text on one line", () => {
    const bios = writeBios(full, 160, { lineBreaks: false });
    expect(bios.map((bio) => bio.style)).toEqual(["One sentence each", "Divided", "Proof first", "Lowercase", "Short"]);
    for (const bio of bios) expect(bio.text).not.toContain("\n");
    expect(bios[1].text).toBe("Wedding photographer | couples in Austin | 200+ weddings since 2019 | Book a free call below");
    expect(bios[2].text).toBe("200+ weddings since 2019 | Wedding photographer for couples in Austin | Book a free call below");
    expect(bios[3].text).toBe("wedding photographer · couples in austin · 200+ weddings since 2019 · book a free call below");
    expect(bios[4].text).toBe("Wedding photographer | Book a free call below");
    const withEmoji = writeBios({ ...full, emoji: true }, 160, { lineBreaks: false });
    expect(withEmoji[1].text).toBe("✨ Wedding photographer | couples in Austin | 200+ weddings since 2019 | 👇 Book a free call below");
  });

  it("leaves answers out, and says so, on a platform with a shorter limit", () => {
    const bios = writeBios(full, 80);
    for (const bio of bios) expect(bio.length).toBeLessThanOrEqual(80);
    const stacked = bios.find((bio) => bio.style === "Stacked lines")!;
    expect(stacked.text).toBe("Wedding photographer\nFor couples in Austin\nBook a free call below");
    expect(stacked.shortened).toBe(true);
    expect(bios.find((bio) => bio.style === "Short")!.shortened).toBe(false);
  });
});
