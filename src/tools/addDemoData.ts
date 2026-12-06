/**
 * Adds a demo household with made-up Finnish data, for screenshots.
 *
 * The script creates the group "Virtasen koti" with the users `aino` and `eero`
 * (password `salasana`), or reuses them if they exist. It never touches other
 * groups, so you can run it on a database that has real data in it.
 *
 * On the first run, the script creates the monthly bills and salaries as
 * recurring expenses. The server generates their monthly rows when you open a
 * month. The one-off purchases cover the days from the start of the month two
 * months back up to today. A rerun adds purchases only for the days after the
 * latest purchase, so a rerun on the same day adds nothing.
 */
import { DateTime } from 'luxon';

import { evenBeneficiaryDivision, ExpenseInput, ExpenseType } from 'shared/expense';
import { ISODate, toDateTime, toISODate } from 'shared/time';
import { ObjectId } from 'shared/types';
import { Money } from 'shared/util';
import { createExpense } from 'server/data/BasicExpenseService';
import { db, DbTask, shutdownDb } from 'server/data/Db';
import { createRecurringFromExpense } from 'server/data/RecurringExpenseDb';
import { logger } from 'server/Logger';

const GROUP_NAME = 'Virtasen koti';
const PASSWORD = 'salasana';
const MONTHS_BACK = 2;

interface DemoUser {
  key: 'aino' | 'eero';
  firstName: string;
  lastName: string;
  email: string;
}

const USERS: DemoUser[] = [
  { key: 'aino', firstName: 'Aino', lastName: 'Virtanen', email: 'aino@example.com' },
  { key: 'eero', firstName: 'Eero', lastName: 'Virtanen', email: 'eero@example.com' },
];

type SourceKey = 'yhteinen' | 'aino' | 'eero';

const SOURCES: { key: SourceKey; name: string; image: string; users: DemoUser['key'][] }[] = [
  { key: 'yhteinen', name: 'Yhteinen tili', image: 'spankki.png', users: ['aino', 'eero'] },
  { key: 'aino', name: 'Ainon tili', image: 'op-orange.png', users: ['aino'] },
  { key: 'eero', name: 'Eeron tili', image: 'op-white.png', users: ['eero'] },
];

const CATEGORIES: Record<string, string[]> = {
  Asuminen: ['Vuokra', 'Sähkö', 'Vesi', 'Kotivakuutus', 'Laajakaista'],
  Ruoka: ['Ruokakauppa', 'Työpaikkalounas', 'Ravintolat'],
  Liikenne: ['Julkinen liikenne', 'Polttoaine'],
  Viihde: ['Suoratoisto', 'Elokuvat', 'Kirjat'],
  Terveys: ['Apteekki'],
  Muut: ['Puhelin', 'Vaatteet'],
  Tulot: ['Palkka'],
};

type Ids = {
  groupId: ObjectId;
  users: Record<DemoUser['key'], ObjectId>;
  sources: Record<SourceKey, ObjectId>;
  /** Subcategory ids by name. The subcategory names are unique in the demo group. */
  categories: Record<string, ObjectId>;
};

interface Entry {
  title: string;
  receiver: string;
  category: string;
  sum: Money;
  user: DemoUser['key'];
  source: SourceKey;
  type?: ExpenseType;
  /** Benefits both users even when the purchase is paid from one user's account. */
  shared?: boolean;
}

interface RecurringEntry extends Omit<Entry, 'sum'> {
  sum: string;
  day: number;
}

// Days stay at 28 or below so that the monthly recurrence keeps the same day
// in every month.
const RECURRING: RecurringEntry[] = [
  {
    title: 'Vuokra',
    receiver: 'Kiinteistö Oy Koivukuja',
    category: 'Vuokra',
    sum: '1150.00',
    user: 'aino',
    source: 'yhteinen',
    day: 2,
  },
  {
    title: 'Vesiennakko',
    receiver: 'Kiinteistö Oy Koivukuja',
    category: 'Vesi',
    sum: '38.00',
    user: 'aino',
    source: 'yhteinen',
    day: 2,
  },
  {
    title: 'Sähkölasku',
    receiver: 'Helen Oy',
    category: 'Sähkö',
    sum: '64.80',
    user: 'eero',
    source: 'yhteinen',
    day: 12,
  },
  {
    title: 'Kotivakuutus',
    receiver: 'Vakuutusyhtiö Turva',
    category: 'Kotivakuutus',
    sum: '27.40',
    user: 'eero',
    source: 'yhteinen',
    day: 8,
  },
  {
    title: 'Laajakaista',
    receiver: 'Elisa Oyj',
    category: 'Laajakaista',
    sum: '34.90',
    user: 'aino',
    source: 'yhteinen',
    day: 20,
  },
  {
    title: 'Suoratoistopalvelu',
    receiver: 'Netflix',
    category: 'Suoratoisto',
    sum: '13.99',
    user: 'eero',
    source: 'eero',
    shared: true,
    day: 17,
  },
  {
    title: 'Puhelinliittymä',
    receiver: 'DNA Oyj',
    category: 'Puhelin',
    sum: '19.90',
    user: 'aino',
    source: 'aino',
    day: 22,
  },
  {
    title: 'Puhelinliittymä',
    receiver: 'Telia Finland',
    category: 'Puhelin',
    sum: '24.90',
    user: 'eero',
    source: 'eero',
    day: 22,
  },
  {
    title: 'HSL-kausilippu',
    receiver: 'HSL',
    category: 'Julkinen liikenne',
    sum: '64.70',
    user: 'aino',
    source: 'aino',
    day: 5,
  },
  {
    title: 'Palkka',
    receiver: 'Helsingin kaupunki',
    category: 'Palkka',
    sum: '3420.00',
    user: 'aino',
    source: 'aino',
    type: 'income',
    day: 15,
  },
  {
    title: 'Palkka',
    receiver: 'Ohjelmistotalo Oy',
    category: 'Palkka',
    sum: '3870.00',
    user: 'eero',
    source: 'eero',
    type: 'income',
    day: 28,
  },
];

async function addDemoData() {
  checkNotProduction();
  const today = toDateTime().startOf('day');
  const windowStart = today.startOf('month').minus({ months: MONTHS_BACK });
  await db.tx(async tx => {
    const existing = await findGroup(tx);
    const ids = existing ?? (await createGroup(tx));
    if (!existing) {
      await createRecurring(tx, ids, windowStart);
    }
    const lastDate = await lastPurchaseDate(tx, ids.groupId);
    const firstDay = lastDate ? toDateTime(lastDate).plus({ days: 1 }) : windowStart;
    let count = 0;
    for (let day = DateTime.max(firstDay, windowStart); day <= today; day = day.plus({ days: 1 })) {
      for (const entry of purchasesForDay(day)) {
        await addEntry(tx, ids, entry, toISODate(day));
        count++;
      }
    }
    logger.info({ groupId: ids.groupId, count }, 'Added demo purchases');
  });
  logger.info(
    { users: USERS.map(u => u.key), password: PASSWORD },
    `Demo data is ready in the group "${GROUP_NAME}"`,
  );
}

function checkNotProduction() {
  const dbUrl = process.env.DB_URL;
  if (process.env.NODE_ENV === 'production' || (dbUrl && dbUrl === process.env.PROD_DB_URL)) {
    throw new Error('Refusing to add demo data to the production database');
  }
}

async function findGroup(tx: DbTask): Promise<Ids | undefined> {
  const group = await tx.oneOrNone<{ id: ObjectId }>(
    `SELECT id FROM groups WHERE name = $/name/ ORDER BY id LIMIT 1`,
    { name: GROUP_NAME },
  );
  if (!group) return undefined;
  const groupId = group.id;
  const users = await tx.manyOrNone<{ id: ObjectId; username: string }>(
    `SELECT u.id, u.username FROM users u
      JOIN group_users gu ON gu.user_id = u.id AND gu.group_id = $/groupId/`,
    { groupId },
  );
  const sources = await tx.manyOrNone<{ id: ObjectId; name: string }>(
    `SELECT id, name FROM sources WHERE group_id = $/groupId/`,
    { groupId },
  );
  const categories = await tx.manyOrNone<{ id: ObjectId; name: string }>(
    `SELECT id, name FROM categories WHERE group_id = $/groupId/ AND parent_id IS NOT NULL`,
    { groupId },
  );
  return {
    groupId,
    users: byKey(
      USERS.map(u => u.key),
      k => users.find(u => u.username === k)?.id,
      'user',
    ),
    sources: byKey(
      SOURCES.map(s => s.key),
      k => sources.find(s => s.name === SOURCES.find(d => d.key === k)!.name)?.id,
      'source',
    ),
    categories: byKey(
      Object.values(CATEGORIES).flat(),
      k => categories.find(c => c.name === k)?.id,
      'category',
    ),
  };
}

function byKey<K extends string>(
  keys: K[],
  find: (key: K) => ObjectId | undefined,
  what: string,
): Record<K, ObjectId> {
  const result = {} as Record<K, ObjectId>;
  for (const key of keys) {
    const id = find(key);
    if (!id) {
      throw new Error(
        `The group "${GROUP_NAME}" has no ${what} "${key}". Delete the group to start over.`,
      );
    }
    result[key] = id;
  }
  return result;
}

async function createGroup(tx: DbTask): Promise<Ids> {
  logger.info(`Creating the demo group "${GROUP_NAME}"`);
  for (const u of USERS) {
    const taken = await tx.oneOrNone(`SELECT id FROM users WHERE username = $/username/`, {
      username: u.key,
    });
    if (taken) {
      throw new Error(`The username "${u.key}" is already taken by another user`);
    }
  }
  const groupId = (
    await tx.one<{ id: ObjectId }>(`INSERT INTO groups (name) VALUES ($/name/) RETURNING id`, {
      name: GROUP_NAME,
    })
  ).id;

  const users = {} as Ids['users'];
  for (const u of USERS) {
    users[u.key] = (
      await tx.one<{ id: ObjectId }>(
        `INSERT INTO users (username, email, password, first_name, last_name, default_group_id)
          VALUES ($/username/, $/email/, encode(digest($/password/, 'sha1'), 'hex'),
            $/firstName/, $/lastName/, $/groupId/)
          RETURNING id`,
        { ...u, username: u.key, password: PASSWORD, groupId },
      )
    ).id;
  }

  const sources = {} as Ids['sources'];
  for (const s of SOURCES) {
    const sourceId = (
      await tx.one<{ id: ObjectId }>(
        `INSERT INTO sources (group_id, name, image) VALUES ($/groupId/, $/name/, $/image/)
          RETURNING id`,
        { groupId, name: s.name, image: s.image },
      )
    ).id;
    for (const userKey of s.users) {
      await tx.none(
        `INSERT INTO source_users (source_id, user_id, share) VALUES ($/sourceId/, $/userId/, 1)`,
        { sourceId, userId: users[userKey] },
      );
    }
    sources[s.key] = sourceId;
  }

  for (const u of USERS) {
    await tx.none(
      `INSERT INTO group_users (user_id, group_id, default_source_id)
        VALUES ($/userId/, $/groupId/, $/sourceId/)`,
      { userId: users[u.key], groupId, sourceId: sources.yhteinen },
    );
  }

  const categories: Ids['categories'] = {};
  for (const [parent, children] of Object.entries(CATEGORIES)) {
    const parentId = (
      await tx.one<{ id: ObjectId }>(
        `INSERT INTO categories (group_id, name) VALUES ($/groupId/, $/name/) RETURNING id`,
        { groupId, name: parent },
      )
    ).id;
    for (const child of children) {
      categories[child] = (
        await tx.one<{ id: ObjectId }>(
          `INSERT INTO categories (group_id, parent_id, name)
            VALUES ($/groupId/, $/parentId/, $/name/) RETURNING id`,
          { groupId, parentId, name: child },
        )
      ).id;
    }
  }
  return { groupId, users, sources, categories };
}

async function createRecurring(tx: DbTask, ids: Ids, windowStart: DateTime) {
  for (const r of RECURRING) {
    const date = toISODate(windowStart.set({ day: r.day }));
    const { expenseId } = await addEntry(tx, ids, { ...r, sum: Money.from(r.sum) }, date);
    await createRecurringFromExpense(tx, ids.groupId, ids.users[r.user], expenseId, {
      period: { amount: 1, unit: 'months' },
    });
  }
  logger.info({ count: RECURRING.length }, 'Created recurring expenses');
}

function addEntry(tx: DbTask, ids: Ids, entry: Entry, date: ISODate) {
  const type = entry.type ?? 'expense';
  const userId = ids.users[entry.user];
  const input: ExpenseInput = {
    type,
    title: entry.title,
    receiver: entry.receiver,
    sum: entry.sum.toString(),
    date,
    userId,
    sourceId: ids.sources[entry.source],
    categoryId: ids.categories[entry.category],
    confirmed: true,
    description: null,
    ...(entry.shared
      ? { division: evenBeneficiaryDivision(type, entry.sum, Object.values(ids.users)) }
      : {}),
  };
  return createExpense(tx, userId, ids.groupId, input, ids.sources.yhteinen);
}

async function lastPurchaseDate(tx: DbTask, groupId: ObjectId): Promise<ISODate | undefined> {
  const row = await tx.one<{ date: ISODate | null }>(
    `SELECT MAX(date) AS date FROM expenses
      WHERE group_id = $/groupId/ AND subscription_id IS NULL`,
    { groupId },
  );
  return row.date ?? undefined;
}

/**
 * Returns the purchases for one day. The random generator is seeded with the
 * date, so the same day always gets the same purchases.
 */
function purchasesForDay(day: DateTime): Entry[] {
  const random = seededRandom(toISODate(day));
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];
  const cents = (min: number, max: number) =>
    Money.cent.multiply(Math.round(min * 100 + random() * (max - min) * 100));
  const payer = () => pick<DemoUser['key']>(['aino', 'eero']);
  const weekend = day.weekday >= 6;
  const entries: Entry[] = [];

  if (random() < (weekend ? 0.8 : 0.5)) {
    const user = payer();
    const fromCommon = random() < 0.6;
    entries.push({
      title: 'Ruokaostokset',
      receiver: pick([
        'K-Citymarket Ruoholahti',
        'Prisma Kannelmäki',
        'Lidl Pitäjänmäki',
        'S-market Munkkivuori',
        'Alepa Töölö',
      ]),
      category: 'Ruokakauppa',
      sum: weekend ? cents(45, 130) : cents(8, 55),
      user,
      source: fromCommon ? 'yhteinen' : user,
      shared: !fromCommon,
    });
  }
  if (!weekend) {
    for (const user of ['aino', 'eero'] as const) {
      if (random() < 0.3) {
        entries.push({
          title: 'Lounas',
          receiver: pick(['Lounasravintola Pihka', 'Ravintola Sävel', 'Kahvila Kultakala']),
          category: 'Työpaikkalounas',
          sum: cents(11.5, 14.9),
          user,
          source: user,
        });
      }
    }
  }
  if (day.weekday >= 5 && random() < 0.35) {
    const user = payer();
    entries.push({
      title: 'Illallinen',
      receiver: pick(['Ravintola Kuu', 'Pizzeria Napoli', 'Sushibaari Momo', 'Bistro Lyhty']),
      category: 'Ravintolat',
      sum: cents(42, 96),
      user,
      source: user,
      shared: true,
    });
  }
  const occasional: [number, () => Entry][] = [
    [
      0.06,
      () => ({
        title: 'Apteekkiostokset',
        receiver: 'Yliopiston Apteekki',
        category: 'Apteekki',
        sum: cents(6, 38),
        user: payer(),
        source: 'yhteinen',
      }),
    ],
    [
      0.08,
      () => ({
        title: 'Tankkaus',
        receiver: pick(['Neste Lauttasaari', 'St1 Konala', 'ABC Tammisto']),
        category: 'Polttoaine',
        sum: cents(52, 84),
        user: 'eero',
        source: 'yhteinen',
      }),
    ],
    [
      0.04,
      () => {
        const user = payer();
        return {
          title: 'Vaatteita',
          receiver: pick(['Stockmann', 'Halonen', 'Kappahl']),
          category: 'Vaatteet',
          sum: cents(25, 120),
          user,
          source: user,
        };
      },
    ],
    [
      0.04,
      () => ({
        title: 'Elokuvaliput',
        receiver: 'Finnkino Tennispalatsi',
        category: 'Elokuvat',
        sum: cents(26, 34),
        user: payer(),
        source: 'yhteinen',
      }),
    ],
    [
      0.04,
      () => {
        const user = payer();
        return {
          title: 'Kirja',
          receiver: 'Akateeminen Kirjakauppa',
          category: 'Kirjat',
          sum: cents(14, 36),
          user,
          source: user,
        };
      },
    ],
  ];
  for (const [probability, create] of occasional) {
    if (random() < probability) entries.push(create());
  }
  return entries;
}

/** Mulberry32, seeded with a hash of the given string. */
function seededRandom(seed: string): () => number {
  let state = 0;
  for (const char of seed) {
    state = (Math.imul(state, 31) + char.charCodeAt(0)) | 0;
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

addDemoData()
  .catch(e => {
    logger.error(e, 'Could not add demo data');
    process.exitCode = 1;
  })
  .finally(() => shutdownDb());
