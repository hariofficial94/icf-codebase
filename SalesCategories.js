/**
 * The sales head's product categories (1 Jan 2027, Hari)
 * ======================================================
 * Targets are set for a category, not for single products: 50 Premium can be any
 * mix of Premium IWC, EWC, with or without wash basin. The sales head makes the
 * categories on the My team tab. A product is in one category at most, so a sale
 * never counts twice. A product in no category counts towards no category target,
 * only towards the overall order value.
 *
 * These are the categories for the NEXT commitment. A commitment keeps its own
 * copy (SalesCommit.js), so changing them here leaves committed numbers alone.
 *
 * TAB (created on first save): Sales Categories
 *   Head Code | Category | Products (one per line) | Updated By | Updated At
 */
var SG_SHEET = 'Sales Categories';
var SG_HEADERS = ['Head Code', 'Category', 'Products', 'Updated By', 'Updated At'];
var SG_MAX = 40;

/** [{ name, items: [product] }] of this head, in the order saved. */
function scCategories_(head) {
  return stRows_(SG_SHEET, SG_HEADERS.length).filter(function (r) { return stCode_(r[0]) === head; })
    .map(function (r) { return { name: String(r[1] || '').trim(), items: scItems_(r[2]) }; })
    .filter(function (c) { return c.name && c.items.length; });
}

/** The head saves all categories at once. form = { categories: [{ name, products: [name] }] } */
function saveSalesCategories_(form) {
  var me = CURRENT_STAFF_;
  return stLocked_(function () {
    if (!stTeamOf_(me.code, getStaffMap_(true)).length) throw new Error('Only the sales head can change the categories.');
    var names = {}, used = {}, where = {}, out = [];
    scCategories_(me.code).forEach(function (c) { c.items.forEach(function (p) { names[spKey_(p)] = p; }); }); // a retired product may stay
    getProductList_().forEach(function (p) { names[spKey_(p)] = String(p).trim(); });
    (form && form.categories || []).forEach(function (c) {
      var name = String(c && c.name || '').trim().replace(/\s+/g, ' '), items = [];
      if (!name) throw new Error('Give every category a name.');
      if (name.length > 60) throw new Error('Keep the category name under 60 letters.');
      if (used[spKey_(name)]) throw new Error('Two categories are called ' + name + '.');
      used[spKey_(name)] = true;
      (c.products || []).forEach(function (p) {
        var k = spKey_(p);
        if (!names[k]) throw new Error('A product isn’t in the product list any more. Refresh the page and try again.');
        if (where[k] === name) return;
        if (where[k]) throw new Error(names[k] + ' is in both ' + where[k] + ' and ' + name + '. Keep it in one.');
        where[k] = name; items.push(names[k]);
      });
      if (!items.length) throw new Error('Add at least one product to ' + name + ', or remove the category.');
      out.push([me.code, name, items.join('\n'), stWho_(), new Date()]);
    });
    if (!out.length) throw new Error('Make at least one category.');
    if (out.length > SG_MAX) throw new Error('That is too many categories.');
    var sheet = stSheet_(SG_SHEET, SG_HEADERS);
    var old = stRows_(SG_SHEET, SG_HEADERS.length), rows = old.filter(function (r) { return stCode_(r[0]) !== me.code; }).concat(out);
    while (rows.length < old.length) rows.push(['', '', '', '', '']); // blanks over what's left of a longer list
    if (sheet.getMaxRows() < rows.length + 1) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 1 - sheet.getMaxRows());
    sheet.getRange(2, 2, rows.length, 2).setNumberFormat('@'); // a name such as 1-2 stays text
    sheet.getRange(2, 1, rows.length, SG_HEADERS.length).setValues(rows);
    SpreadsheetApp.flush();
    return { categories: scCategories_(me.code) };
  });
}
