import { expect, test } from "@playwright/test";

test("a leader builds a schedule from scratch", async ({ page }) => {
  // Ministry and roles
  await page.goto("/ministries");
  await page.getByLabel("Nome do ministério").fill("Louvor");
  await page.getByRole("button", { name: "Criar ministério" }).click();
  await page.getByLabel("Nova função em Louvor").fill("Vocal");
  await page.getByRole("button", { name: "Adicionar função" }).click();
  await expect(page.getByText("Vocal · 1 por evento")).toBeVisible();

  // Volunteer who sings
  await page.goto("/volunteers");
  await page.getByLabel("Nome", { exact: true }).fill("Alice Teste");
  await page.getByLabel(/Vocal/).check();
  await page.getByRole("button", { name: "Adicionar voluntário" }).click();
  await expect(page.getByRole("heading", { name: "Alice Teste" })).toBeVisible();

  // Event and assignment
  await page.goto("/events");
  await page.getByLabel("Título").fill("Culto de domingo");
  await page.getByLabel("Data").fill("2099-01-04");
  await page.getByRole("button", { name: "Criar evento" }).click();
  await expect(page.getByRole("heading", { name: "Culto de domingo" })).toBeVisible();

  const slot = page.getByTestId("slot-Vocal");
  await expect(slot.getByText("0/1")).toBeVisible();
  await slot.getByRole("button", { name: "Escalar" }).click();
  await expect(slot.getByText("1/1")).toBeVisible();
  await expect(slot.getByText("Alice Teste")).toBeVisible();

  // The events list shows the slot as filled
  await page.goto("/events");
  await expect(page.getByRole("row", { name: /Culto de domingo/ }).getByText("1/1")).toBeVisible();
});
