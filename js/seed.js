// Default setup for a fresh tablet. Everything here can be changed on the admin screen.
// Item types: check (default), temps, co2, sanitizer, stock, text, drawer (info only).
window.SEED = (function () {
  let n = 0;
  const t = (text, extra) => Object.assign({ id: 'i' + (++n).toString(36), text, type: 'check' }, extra || {});
  const s = (title, items) => ({ id: 's' + (++n).toString(36), title, items });

  const checklists = {
    'bartender-opening': [
      s('Outside & entry', [
        t('Clock in'),
        t('Pick up trash: sidewalk in front of the building and beer garden out to the street, inside the beer garden, the back alley, and along the side of the building (10 ft out, or anything large)'),
        t('Clean the front door glass'),
        t('Put out patio tables and chairs'),
      ]),
      s('Lights & equipment', [
        t('Turn on taproom lights'),
        t('Turn on the lights in the soda fridge, crowler cooler, and bar cooler (the coolers themselves stay on 24/7)'),
        t('Record the temperature of each cooler. Tell the manager if any are out of range', { type: 'temps', required: true }),
        t('Check the CO2 mixer and lines for leaks'),
        t('Record the reading on the walk-in CO2 monitor and confirm it shows a safe level', { type: 'co2', required: true }),
        t('Turn on TVs, music, and video games'),
      ]),
      s('Bar setup', [
        t('Return mats and grates to the bar; put the mat cart back in its spot'),
        t('Pull tap plugs and place them in a cup of sanitizer'),
        t('Pour-test every tap'),
        t('Fill wash sinks: cleaner, hot water, sanitizer'),
        t('Fill sanitizer buckets, test with a strip, and tag them with the time', { type: 'sanitizer', required: true }),
        t('Fill holes in the bottle cooler: labels out, 8 per row'),
        t('Wipe the bar counter, drink shelf, front window counter, and high-top tables with Dawn water'),
        t('Wipe beer hall tables and benches with germicide or bucket sanitizer; touch up anything missed last night'),
        t('Check and fill napkins'),
      ]),
      s('Bathrooms', [
        t('Soap, hand sanitizer, paper towels, and toilet paper stocked'),
        t('Toilets, sinks, and mirrors clean'),
      ]),
      s('Stock check', [
        t('Record the amount on hand for each stock item. Anything at or below its re-order point is flagged for the manager', { type: 'stock' }),
        t('Anything else that needs restocking', { type: 'text', key: 'otherNeeded' }),
        t('Notes: any issues found during opening', { type: 'text', key: 'openingNotes' }),
      ]),
      s('At opening time', [
        t('Read the message board for taproom and kitchen updates'),
        t('At the posted opening time (not before): unlock both front doors and turn on the OPEN sign'),
      ]),
    ],
    'manager-opening': [
      s('Opening', [
        t('Count the drawers and petty cash on the Cash tab (Start of day). One drawer on weekdays; two on Friday nights, Saturdays, and Sundays', { type: 'cash', stage: 'start', required: true }),
        t('Put each counted drawer in the register', { type: 'drawer' }),
        t('Confirm both POS tablets and card readers are on, charged, and connected'),
        t('Check in with the kitchen: 86\'d items and out-of-stocks; update the message board'),
        t('Confirm 86\'d items are marked in the POS'),
        t('Review today\'s events with the Events Manager: band or A/V setup, sound check, trivia prizes, projector'),
        t('Confirm the right beers are on for today\'s events with the Cellar Manager; note any low kegs'),
        t('Check staffing against the schedule and handle any call-outs'),
        t('Walk the opening checklist and initial each area (Review tab)'),
      ]),
    ],
    'bartender-closing': [
      s('Bar', [
        t('Fill holes in the bottle cooler (labels out, 8 per row); turn off the lights in the soda fridge, crowler cooler, and bar cooler (leave the coolers running)'),
        t('Record the temperature of each cooler. Tell the manager if any are out of range', { type: 'temps', required: true }),
        t('Check the CO2 mixer and lines for leaks'),
        t('Record the reading on the walk-in CO2 monitor and confirm it shows a safe level', { type: 'co2', required: true }),
        t('Restock the keg walk-in with backups for low kegs; every keg on a shelf. No tapped kegs on the floor'),
        t('Date all opened bottles: wine, orange juice, cranberry juice'),
        t('Clean the coffee maker and Nespresso (grounds, filter, pot); run water through before restocking'),
        t('Clean the crowler machine / can seamer and regrease the can seamer'),
        t('Clean wine coolers, grates, and drip trays'),
        t('Clean the tap wall; plug every tap (tap wall, wine cooler, tap cooler) with sanitized plugs'),
        t('Wipe the bar counter, drink shelf, and front window counter with Dawn water'),
        t('Wipe stainless steel tables with germicide or bucket sanitizer'),
        t('Wipe POS tablets and card readers; plug them in to charge'),
        t('Spray down mats and grates; place on the dry rack in back'),
        t('Clean the water spray bottles'),
        t('Clean and clear the glass sinks (no glasses left) and the hand sink'),
        t('Empty sanitizer buckets and remove the tags'),
        t('Sweep and mop behind the bar, including under shelves, sinks, tables, and coolers'),
        t('Mop the walk-in'),
      ]),
      s('Expo', [
        t('Wipe the sell window and stainless table; sweep under the table and shelf'),
        t('Empty and clean the steam well; return pans to the kitchen'),
        t('Throw away remaining food tickets'),
        t('Restock forks, spoons, knives, 8 oz soup / portion cups, chips, and to-go boxes and bags'),
        t('HEALTH CODE: utensils handle-up. Every fork, knife, and spoon goes in its container with the handle facing up and the eating end at the bottom. This was cited on a health inspection. Check every container.', { highlight: true }),
      ]),
      s('Taproom', [
        t('Wipe high-top tables with Dawn water; wipe beer hall tables and benches with germicide or bucket sanitizer'),
        t('Sanitize the arcade games and lounge'),
        t('Empty, clean, rinse, and return bus tubs'),
        t('Wipe and refill napkin holders'),
        t('Wipe, sanitize, and reset menus'),
        t('Pull chairs and benches out from the tables'),
        t('Dust-mop, then detail-sweep around the bar, table legs, lounge, and baseboards'),
        t('Mop the taproom floor, including where the chairs and benches sat'),
        t('Reset chairs and benches; vacuum rugs'),
      ]),
      s('Outside', [
        t('Bus all glassware from the beer garden and patio'),
        t('Put away beer garden games (cornhole, large Jenga)'),
        t('Pick up trash in the beer garden'),
        t('Lower the beer garden umbrellas'),
        t('Wipe patio tables and chairs with germicide or bucket sanitizer, then bring in the patio furniture'),
        t('Bring in the patio speaker; close and lock the garage door'),
        t('Turn off the patio heaters'),
        t('Lock the beer garden gate'),
      ]),
      s('Bathrooms', [
        t('Clean sinks and toilets with germicide; wipe mirrors, counters, and changing tables'),
        t('Restock paper towels, toilet paper, hand soap, and hand sanitizer'),
        t('Restock feminine product boxes with bags'),
        t('Sweep and mop'),
      ]),
      s('Final', [
        t('Empty every trash can and take all trash to the dumpster'),
        t('Rinse out the trash cans and clean the lids'),
        t('Once the cans are dry, put in new trash bags'),
        t('Take dirty towels to the dirty towel bin in the brewery'),
        t('Return brooms, mops, and buckets to the janitor\'s closet'),
      ]),
      s('At close', [
        t('Turn off the OPEN sign'),
        t('Turn off music, TVs, cable boxes, projector, and video games'),
        t('Lock both front doors once all guests have left'),
        t('Check that the back and brewery doors are locked and the walk-in doors are shut'),
        t('Clean the front door glass'),
      ]),
    ],
    'manager-closing': [
      s('Walk-through', [
        t('Walk every area against the bartender closing list and initial it (Review tab). Anything missed gets fixed before clock-out'),
        t('Note who needs coaching on any item that keeps getting missed', { type: 'text', key: 'coaching' }),
      ]),
      s('Money', [
        t('POS end-of-day: confirm every tab is closed, batch out the card readers, and print the sales summary'),
        t('Take the drawers to the office. All money counting happens there'),
        t('Count down each drawer and petty cash on the Cash tab (End of day) and enter the Arryved cash sales', { type: 'cash', stage: 'end', required: true }),
        t('Reset each drawer to $200 using the cash drawer setup breakdown', { type: 'drawer' }),
        t('Put the day\'s cash sales in their own envelope; write the date and the cash total on it and initial it'),
        t('Put the closeout paperwork in its own envelope, dated and initialed'),
        t('Put the drawers and both envelopes in the safe'),
      ]),
      s('Notes for tomorrow', [
        t('Low kegs, low stock, and items to order', { type: 'text', key: 'tomorrowStock' }),
        t('86\'d items, repairs needed, and any incident reports. Also post them on the message board', { type: 'text', key: 'tomorrowNotes' }),
      ]),
      s('Lock-up', [
        t('Both front doors, garage door, and beer garden gate locked'),
        t('Lights off in the taproom and backroom'),
        t('Clock out all staff in the POS'),
        t('Arm the alarm on the way out (anyone with a code can, but it should be the manager). If it won\'t arm, call the GM or owners'),
      ]),
    ],
  };

  // dow: 0 Sun ... 6 Sat. monthly = that weekday in the first week of the month.
  const periodic = [
    { id: 'p1', role: 'bartender', text: 'Deep-clean bathrooms: walls, grout, vents, and floor drains', schedule: { kind: 'weekly', days: [2] } },
    { id: 'p2', role: 'bartender', text: 'Wipe baseboards, windows, and light fixtures', schedule: { kind: 'weekly', days: [3] } },
    { id: 'p3', role: 'bartender', text: 'Clean cooler and walk-in shelves and door gaskets', schedule: { kind: 'weekly', days: [4] } },
    { id: 'p4', role: 'manager', text: 'Check today\'s bartender deep-clean task and initial it (help as needed)', schedule: { kind: 'weekly', days: [2, 3, 4] } },
    { id: 'p5', role: 'manager', text: 'Inventory count: beer, consumables, cleaning supplies, merch', schedule: { kind: 'weekly', days: [3] } },
    { id: 'p6', role: 'manager', text: 'Check fire extinguishers and the first-aid kit; confirm exits are clear', schedule: { kind: 'monthly', dow: 1 } },
    { id: 'p7', role: 'manager', text: 'Review staff certifications (Admin > Staff); renew any flagged as expiring', schedule: { kind: 'monthly', dow: 1 } },
  ];

  const coolers = [
    { id: 'c1', name: 'Walk-in', min: 34, max: 40 },
    { id: 'c2', name: 'Crowler cooler', min: 34, max: 40 },
    { id: 'c3', name: 'Soda cooler', min: 34, max: 40 },
    { id: 'c4', name: 'Wine kegerator', min: null, max: 50, note: 'set to 40°F' },
    { id: 'c5', name: 'Bar cooler', min: 34, max: 40 },
  ];

  const vendors = [
    { id: 'v1', name: 'GFS', what: 'Bar detergent and sanitizer, cleaning supplies, trash bags, gloves, paper goods, chips, cups, plastic utensils', contact: '', orderDay: null, deliveryDay: null },
    { id: 'v2', name: 'BJs', what: 'Bulk dry goods', contact: '', orderDay: null, deliveryDay: null },
    { id: 'v3', name: 'Publix', what: 'Misc. dry goods, blue tape', contact: '', orderDay: null, deliveryDay: null },
    { id: 'v4', name: 'Classic Deli', what: 'Deli meats and cheeses (kitchen)', contact: '', orderDay: null, deliveryDay: null },
    { id: 'v5', name: 'Olde Hearth', what: 'Bread, pretzels (kitchen)', contact: '', orderDay: null, deliveryDay: null },
    { id: 'v6', name: 'Nuts.com', what: 'Raw peanuts (kitchen)', contact: '', orderDay: null, deliveryDay: null },
  ];

  let k = 0;
  const st = (area, name, unit, reorder, vendor) => ({ id: 'k' + (++k), area, name, unit, reorder, vendor: vendor || '' });
  // Re-order points from "Order Sheet - Kitchen & Taproom.xlsx". null = not set yet.
  const stock = [
    st('Bar', 'Bar detergent', 'case', 0.5, 'v1'),
    st('Bar', 'Bar sanitizer', 'case', 0.5, 'v1'),
    st('Bar', 'Classic chips', 'case', 1, 'v1'),
    st('Bar', 'Salt & vinegar chips', 'case', 1, 'v1'),
    st('Bar', 'BBQ chips', 'case', 1, 'v1'),
    st('Bar', 'Salt & pepper chips', 'case', 1, 'v1'),
    st('Bar', '16 oz plastic cups', 'sleeve', null, 'v1'),
    st('Bar', '10 oz plastic cups', 'sleeve', null, 'v1'),
    st('Bar', 'Plastic forks', 'box', null, 'v1'),
    st('Bar', 'Plastic spoons', 'box', null, 'v1'),
    st('Bar', 'Plastic knives', 'box', null, 'v1'),
    st('Bar', 'Glassware', 'rack', null, ''),
    st('Bar', 'Crowler cans', 'case', null, ''),
    st('Bar', 'Crowler lids', 'sleeve', null, ''),
    st('Bar', 'Receipt paper', 'roll', null, ''),
    st('Bar', 'Sanitizer test strips', 'pack', null, ''),
    st('Expo', '8 oz soup cups', 'sleeve', 4, 'v1'),
    st('Bathroom storage', 'Table napkins', 'case', 1, 'v1'),
    st('Bathroom storage', 'Bar paper towels', 'case', 1, 'v1'),
    st('Bathroom storage', 'Bathroom paper towels', 'case', 1, 'v1'),
    st('Bathroom storage', 'Toilet paper', 'case', 1, 'v1'),
    st('Bathroom storage', 'Hand soap', 'cartridge', 3, 'v1'),
    st('Bathroom storage', 'Hand sanitizer', 'cartridge', 3, 'v1'),
    st('Bathroom storage', 'Air freshener', 'cartridge', 3, 'v1'),
    st('Janitor\'s closet', 'Dawn soap', 'jug', 0.5, 'v1'),
    st('Janitor\'s closet', 'Floor cleaner', 'container', 0.5, 'v1'),
    st('Janitor\'s closet', 'Glass cleaner', 'bottle', null, 'v1'),
    st('Janitor\'s closet', 'Germicide', 'bottle', null, 'v1'),
    st('Janitor\'s closet', 'Trash bags, 23 gal', 'box', null, 'v1'),
    st('Janitor\'s closet', 'Trash bags, 13 gal', 'box', null, 'v1'),
    st('Janitor\'s closet', 'Sanitary napkin bags', 'box', null, 'v1'),
    st('Janitor\'s closet', 'Gloves, XL', 'box', 3, 'v1'),
    st('Janitor\'s closet', 'Gloves, L', 'box', 3, 'v1'),
    st('Janitor\'s closet', 'Gloves, M', 'box', 3, 'v1'),
  ];

  const drawer = [
    ['Pennies', 30, 0.01], ['Nickels', 18, 0.05], ['Dimes', 18, 0.10], ['Quarters', 24, 0.25],
    ['$1 bills', 41, 1], ['$5 bills', 12, 5], ['$10 bills', 3, 10], ['$20 bills', 3, 20],
  ];

  return {
    version: 5,
    businessName: 'Dees Brothers Brewery',
    pin: '1234',
    dayCutoffHour: 4,
    certWarnDays: 60,
    reportsPath: '/03 TAPROOM/Nightly Reports',
    dropboxAppKey: '',
    staff: [],
    checklists, periodic, coolers, vendors, stock, drawer,
    lastCounts: {},
  };
})();
