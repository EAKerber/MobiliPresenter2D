const groups = { stages:"management", rules:"management", campaigns:"management", pricing:"commercial", "commercial-resources":"commercial", objects:"technical", finishes:"technical" };
exports.selectAdminSection = async function(page, section) {
  await page.locator('[data-admin-group="' + groups[section] + '"]').click();
  await page.locator('[data-admin-tab="' + section + '"]').click();
};
