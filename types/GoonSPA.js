'use strict';

const fs = require('fs');
const path = require('path');
const FabricSPA = require('@fabric/http/types/spa');
const escapeHtml = require('../functions/escapeHtml');
const pageMeta = require('../functions/pageMeta');
const { FEATURES } = require('../constants');
const HomePage = require('../components/HomePage');
const SiteHeader = require('../components/SiteHeader');
const PermafleetOperation = require('../components/PermafleetOperation');
const PermafleetSchedule = require('../components/PermafleetSchedule');
const PermafleetHeader = require('../components/PermafleetHeader');
const PermafleetSquadrons = require('../components/PermafleetSquadrons');
const PermafleetOnboarding = require('../components/PermafleetOnboarding');
const PermafleetOperate = require('../components/PermafleetOperate');
const PermafleetVotes = require('../components/PermafleetVotes');
const Federations = require('../components/Federations');
const Login = require('../components/Login');
const EventsPage = require('../components/EventsPage');
const OperationsIndex = require('../components/OperationsIndex');
const IdleRPGPage = require('../components/IdleRPGPage');
const IdleRPGPlayerPage = require('../components/IdleRPGPlayerPage');
const Organizations = require('../components/Organizations');
const RedArmyPage = require('../components/RedArmyPage');
const Resources = require('../components/Resources');
const SquadronApplication = require('../components/SquadronApplication');
const DrillsPage = require('../components/DrillsPage');
const QualificationsPage = require('../components/QualificationsPage');
const ToolsPage = require('../components/ToolsPage');
const TournamentsPage = require('../components/TournamentsPage');
const LeaguesPage = require('../components/LeaguesPage');
const DuelLeaderboard = require('../components/DuelLeaderboard');
const ClipsPage = require('../components/ClipsPage');
const VideosPage = require('../components/VideosPage');
const MarketPage = require('../components/MarketPage');
const BountiesPage = require('../components/BountiesPage');
const ShipsPage = require('../components/ShipsPage');
const DiscordPage = require('../components/DiscordPage');
const RsiClaimPage = require('../components/RsiClaimPage');
const WaitingPage = require('../components/WaitingPage');
const MembersPage = require('../components/MembersPage');
const AdminPage = require('../components/AdminPage');
const CampaignsPage = require('../components/CampaignsPage');
const FabricCalendar = require('../components/FabricCalendar');
const MeleeRotationDrill = require('../components/MeleeRotationDrill');
const TournamentBracket = require('../components/TournamentBracket');
const ClipLibrary = require('../components/ClipLibrary');
const ClipTimelineEditor = require('../components/ClipTimelineEditor');
const orgDiscord = require('../functions/orgDiscord');
const allianceRoster = require('../contracts/alliance.json');

const ORGANIZATIONS_FILE = path.join(__dirname, '../contracts/organizations.json');
const OPERATIONS_FILE = path.join(__dirname, '../contracts/operations.json');

const DEFAULTS = {
  title: 'GOON SQUAD',
  // Absolute origin for og:url / og:image (link previews need absolute URLs).
  siteUrl: 'https://goon.vc',
  homeDescription: 'G00N SQUAD: Star Citizen security and infiltration, with friends in most corners of the ’verse. A core member of the PERMAFLEET Protectorate. Membership is by invitation only.',
  loginDescription: 'Sign in to GOON SQUAD with Discord or Fabric Passport.',
  heading: 'GOON SQUAD<sup>&trade;</sup>',
  joinLabel: 'Join the Squad &raquo;',
  joinUrl: 'https://discord.com/servers/g00n-squad-1190527980120850493',
  loginLabel: '&gt; LOGIN &lt;',
  loginPath: '/sessions',
  loginDocumentTitle: 'Login — GOON SQUAD',
  // RSI profile claims (components/RsiClaimPage.js). `/rsi claim` on Discord links here.
  // The page is `/services/rsi`, the same path GoonCitizen publishes for RSI.
  rsiClaimPath: '/services/rsi',
  rsiClaimDocumentTitle: 'Claim your RSI profile — GOON SQUAD',
  rsiClaimDescription: 'Link your Star Citizen handle to your G00N SQUAD profile with a one-time code in your RSI bio, then sync your hangar.',
  // Waiting area for Discord sign-ins awaiting review (components/WaitingPage.js).
  waitingPath: '/waiting',
  waitingDocumentTitle: 'Waiting area — GOON SQUAD',
  waitingDescription: 'Officers on record wait here after signing in with Discord, until an administrator approves them. Everyone else can claim an RSI handle without waiting.',
  // Member directory and profiles (components/MembersPage.js). Until the
  // directory opens, members see only themselves.
  membersPath: '/members',
  membersDocumentTitle: 'Members — GOON SQUAD',
  membersDescription: 'G00N SQUAD members. Sign in to see your profile.',
  // Operator panel (components/AdminPage.js). Unlisted; the API is 404 for anyone else.
  adminPath: '/admin',
  campaignsPath: '/campaigns',
  campaignsDocumentTitle: 'Campaigns — GOON SQUAD',
  campaignsDescription: 'Inspect member campaigns and send a draft by hand.',
  adminDocumentTitle: 'Admin — GOON SQUAD',
  adminDescription: 'G00N SQUAD operator tools. Sign in.',
  eventsPath: '/events',
  eventsLabel: 'EVENTS',
  eventsIntro: 'Upcoming scheduled events from every Discord server we fly with.',
  eventsDocumentTitle: 'EVENTS — GOON SQUAD',
  operationsPath: '/operations',
  // Header link to the PERMAFLEET page.
  allianceLabel: 'PERMAFLEET',
  operationsHeading: 'OPERATIONS',
  operationsIntro: 'Standing operations the Squad flies, runs, or supports.',
  operationsDocumentTitle: 'OPERATIONS — GOON SQUAD',
  // Extra index entries beyond PERMAFLEET: [{ name, path, tagline, summary, links: [{ label, href }] }].
  operations: [],
  // Operations with Discord metrics (PERMAFLEET's card merges its entry); same file services/operations reads.
  operationsFile: OPERATIONS_FILE,
  // IdleRPG: card on /operations + dedicated players & statistics page (data from /services/idlerpg).
  idlerpgPath: '/services/idlerpg',
  idlerpgHeading: 'IDLERPG',
  idlerpgTagline: 'Presence is progress.',
  idlerpgIntro: 'The alliance idle game. Every pilot in a voice channel the bot can see levels up, fights, and loots just by being there — across every PERMAFLEET server at once.',
  idlerpgDocumentTitle: 'IDLERPG — GOON SQUAD',
  organizationsPath: '/organizations',
  organizationsHeading: 'ORGANIZATIONS',
  organizationsIntro: 'Member organizations of the PERMAFLEET Protectorate. Each links to its RSI page, where you can apply.',
  organizationsDocumentTitle: 'PERMAFLEET Organizations — GOON SQUAD',
  // Output of `npm run build:organizations`.
  organizationsFile: ORGANIZATIONS_FILE,
  // RED ARMY: friends of the alliance who are not yet PERMAFLEET members.
  redArmyPath: '/operations/red-army',
  redArmyHeading: 'RED ARMY',
  redArmyIntro: RedArmyPage.intro,
  redArmyDocumentTitle: 'RED ARMY — GOON SQUAD',
  resourcesPath: '/resources',
  resourcesLabel: 'RESOURCES',
  resourcesHeading: 'RESOURCES',
  resourcesIntro: 'Tools and guides for flying with the Squad.',
  resourcesDocumentTitle: 'RESOURCES — GOON SQUAD',
  // Extra index entries beyond GoonCitizen: [{ name, path, tagline, summary, links: [{ label, href }] }].
  resources: [],
  // One-off tools, each a page under /resources. [{ id, name, tagline?, summary?, openLabel?, html, css, script }]
  tools: [{
    id: 'breakdown-tool',
    name: 'Breakdown planner',
    tagline: 'The cheapest shop items to break down for the materials you want to craft.',
    summary: 'Prices and recipes for the current Star Citizen build.',
    openLabel: 'Open the planner',
    html: path.join(__dirname, '../components/tools/breakdown-planner.html'),
    css: path.join(__dirname, '../components/tools/breakdown-planner.css'),
    script: '/tool-scripts/breakdown-planner.js'
  }, {
    id: 'pdc-dashboard',
    name: 'PDC Dashboard',
    tagline: 'Compare point-defense turrets and set the mounts on a Perseus or Polaris.',
    summary: 'Planning numbers only. Unverified, and they change with the patch.',
    openLabel: 'Open the dashboard',
    html: path.join(__dirname, '../components/tools/pdc-dashboard.html'),
    css: path.join(__dirname, '../components/tools/pdc-dashboard.css'),
    script: '/tool-scripts/pdc-dashboard.js'
  }, {
    id: 'navigator',
    name: 'Navigator',
    tagline: 'Quantum travel times from real starmap distances.',
    summary: 'Start with the jump between systems, then a planet, a moon, and a point. Time and fuel follow the drive and the tank.',
    openLabel: 'Open the navigator',
    html: path.join(__dirname, '../components/tools/navigator.html'),
    css: path.join(__dirname, '../components/tools/navigator.css'),
    script: '/tool-scripts/navigator.js'
  }, {
    id: 'headhunters-rep-ledger',
    name: 'Headhunters Rep Ledger',
    tagline: 'Every Headhunters contract by rank, rep, and timer, and the fastest way to Sr. Contractor from where you are.',
    summary: 'Built by Kersa. Star Citizen Wiki data for 4.10.1; the Small Supply runs are unverified.',
    openLabel: 'Open the ledger',
    html: path.join(__dirname, '../components/tools/headhunters-rep-ledger.html'),
    css: path.join(__dirname, '../components/tools/headhunters-rep-ledger.css'),
    script: '/tool-scripts/headhunters-rep-ledger.js'
  }, {
    id: 'permafleet-org-chart',
    name: 'PERMAFLEET Org Chart',
    tagline: 'Build out your squads on the chain of command, from Greenback to the elite units.',
    summary: 'Built by Kersa for PERMAFLEET officers. The roster stays in your browser; export it as JSON to back it up or share it.',
    openLabel: 'Open the chart',
    html: path.join(__dirname, '../components/tools/permafleet-org-chart.html'),
    css: path.join(__dirname, '../components/tools/permafleet-org-chart.css'),
    script: '/tool-scripts/permafleet-org-chart.js'
  }],
  // Flight-training drills: /drills index + one page per drill hosting its Web Component.
  // Staged: /lessons guide + /qualifications tests (contracts/qualifications.json).
  lessonsPath: '/lessons',
  lessonsHeading: 'LESSONS',
  lessonsIntro: 'How PERMAFLEET flies, fights, and leads, in the words of our officers. Scroll through, then take a test.',
  lessonsDocumentTitle: 'LESSONS — GOON SQUAD',
  qualificationsPath: '/qualifications',
  qualificationsHeading: 'QUALIFICATIONS',
  qualificationsIntro: 'Infantry, dogfighting, and leadership tests drawn from our doctrine. Questions are randomized every time.',
  qualificationsDocumentTitle: 'QUALIFICATIONS — GOON SQUAD',
  drillsPath: '/drills',
  drillsHeading: 'DRILLS',
  drillsIntro: 'Interactive flight-training drills. Run them on a second screen while you fly.',
  drillsDocumentTitle: 'DRILLS — GOON SQUAD',
  // [{ id, name, tagline?, summary?, element, script, attributes?: { name: value } }]
  drills: [{
    id: 'melee-rotation',
    name: 'Melee Rotation Drill',
    tagline: 'Evader, attacker, shadow. Splash and rotate.',
    summary: 'Three ships fly a chase chain: the evader runs, the attacker hunts, the shadow tails the attacker with guns cold. Splash the evader and everyone moves up one role while the next pilot on deck joins the tail.',
    element: MeleeRotationDrill.tag,
    script: MeleeRotationDrill.client.url
  }],
  // Tournaments: /tournaments index, /tournaments/<series>, /tournaments/<series>/<date>
  // (records in the tournaments Store, services/tournaments.js).
  tournamentsPath: '/tournaments',
  tournamentsHeading: 'TOURNAMENTS',
  tournamentsIntro: 'Squad tournaments, on record. Create one, score each game, and the winners are kept for posterity.',
  tournamentsDocumentTitle: 'TOURNAMENTS — GOON SQUAD',
  // Leagues: /leagues index and /leagues/<id> (Elo-rated duels, services/leagues.js).
  leaguesPath: '/leagues',
  leaguesHeading: 'LEAGUES',
  leaguesIntro: 'Standing duel leagues with Elo ratings. Start a perpetual ladder or a seasonal one, log each duel, and the ratings update.',
  leaguesDocumentTitle: 'LEAGUES — GOON SQUAD',
  // Clips: /clips library, /clips/timeline session timeline, /clips/projects/<id> editor (services/clips.js).
  clipsPath: '/clips',
  clipsHeading: 'CLIPS',
  clipsTagline: 'Every clip, screenshot, and stream from our Discord, in one library.',
  clipsIntro: 'Every clip and screenshot posted in our Discord clip channels, and the VOD of every stream announced in #streams, grouped into the sessions they were recorded in. Watch every angle of a fight, then cut the best moments together and render the film.',
  clipsDocumentTitle: 'CLIPS — GOON SQUAD',
  clipsTimelineDocumentTitle: 'CLIP TIMELINE — GOON SQUAD',
  clipsTimelineDescription: 'One recording session from our Discord clips, every pilot on their own track, lined up by when it happened.',
  // Videos: /videos and /videos/<project id>, every Clips project as a video (draft until rendered).
  videosPath: '/videos',
  videosHeading: 'VIDEOS',
  videosIntro: 'Every film cut from our Discord clips. A project is a draft until it is rendered; drafts play here at preview quality. Take any of them into DaVinci Resolve, Premiere Pro, or Final Cut Pro, and bring your cut back.',
  videosDocumentTitle: 'VIDEOS — GOON SQUAD',
  // Market: /services/market catalog, listings, sellers, orders, and /mine (services/market.js),
  // mirrored both ways with the Market forum on the G00N SQUAD Discord.
  marketPath: '/services/market',
  marketLabel: 'MARKET',
  marketHeading: 'MARKET',
  marketTagline: 'Ships, paints, and packs from G00N SQUAD members, priced in bitcoin.',
  marketIntro: 'The G00N SQUAD Market forum on the web: every thread is a listing here, and every listing here is a thread there. Prices are in BTC; buy with 2-of-3 escrow between you, the seller, and goon.vc.',
  marketGreyMarket: 'This is a grey market. Pledges change hands by RSI gifting, outside anything RSI supports, so trade with people you know or use escrow. goon.vc never holds your keys or your coins.',
  marketDocumentTitle: 'MARKET — GOON SQUAD',
  marketMineDocumentTitle: 'YOUR MARKET — GOON SQUAD',
  marketMineDescription: 'Your G00N SQUAD Market listings and escrow orders.',
  marketInstallPath: '/services/discord/install',
  // Bounties: /bounties and /bounties/<id> (services/bounties.js). A price in aUEC on an RSI handle.
  bountiesPath: '/bounties',
  bountiesDocumentTitle: 'BOUNTIES — GOON SQUAD',
  bountiesDescription: 'A price on a pilot, in aUEC. Kill them and the poster pays you in game. Posting requires a linked RSI handle.',
  // Ships: /ships, the Star Citizen ship catalog bundled with @rsi/star-citizen (components/ShipsPage.js).
  shipsPath: '/ships',
  shipsDocumentTitle: 'SHIPS — GOON SQUAD',
  shipsDescription: 'Browse every Star Citizen ship and ground vehicle by name, manufacturer, role, and size.',
  // /services/discord: how to use the bot, and the same help as /help, expanded.
  discordPath: '/services/discord',
  discordDocumentTitle: 'DISCORD — GOON SQUAD',
  discordDescription: 'How to use the goon.vc Discord bot, and every slash command it is running, with each argument written out.',
  // 1v1 ladder from the pinned message in G00N SQUAD #1v1-challenges (services/leaderboard.js).
  leaderboardPath: '/resources/1v1-leaderboard',
  leaderboardEndpoint: '/services/leaderboards/1v1',
  leaderboardDocumentTitle: '1v1 Leaderboard — GOON SQUAD',
  leaderboardDescription: 'The G00N SQUAD 1v1 dogfight ladder. Anyone can challenge anyone in #1v1-challenges on Discord, including pilots from other orgs.',
  leaderboardChannelUrl: 'https://discord.com/channels/1190527980120850493/1229937640116064276',
  // Squadron pages that show the top of the ladder.
  leaderboardSquadrons: ['bravo-squadron'],
  gooncitizenPath: '/resources/gooncitizen',
  // A standalone page (assets/resources/developers.html), not an SPA route.
  developersPath: '/resources/developers',
  gooncitizenTagline: 'The companion app for Star Citizen.',
  gooncitizenSummary: 'A desktop app that tracks your in-game statistics and lets you coordinate with your friends through groups: shared chat, missions, and fleets.',
  gooncitizenDocumentTitle: 'GoonCitizen — GOON SQUAD',
  gooncitizenRepoUrl: 'https://github.com/GoonCitizen/star-citizen-live',
  // Overrides the manifest: [{ label, href, version?, size?, sha256?, builtAt? }].
  gooncitizenDownloads: [],
  // Written by `npm run build:downloads`.
  gooncitizenManifest: path.join(__dirname, '../assets/downloads/gooncitizen/index.json'),
  // The Passport browser extension: ZIP + CRX written by `npm run build:downloads -- passport`.
  passportPath: '/resources/passport',
  passportTagline: 'Sign in with your own key.',
  passportSummary: 'A browser extension that holds your Fabric identity and signs you in to goon.vc and other Fabric sites. No password, and no account with anyone else.',
  passportDocumentTitle: 'Fabric Passport — GOON SQUAD',
  passportImage: '/resources/passport.png',
  // The id Chrome gives the signed CRX (from the extension's packing key).
  passportExtensionId: 'mpmnhofkfijhfjpjkdkmbndmpnkpaoem',
  // Overrides the manifest: [{ platform: 'zip' | 'crx', label, href, version?, size?, sha256?, builtAt? }].
  passportDownloads: [],
  passportManifest: path.join(__dirname, '../assets/downloads/passport/index.json'),
  // The highlight above the resources cards ({ eyebrow?, name, path, tagline?,
  // summary?, image?, openLabel?, links? }). null highlights Passport; false shows none.
  resourcesHero: null,
  permafleetPath: '/operations/PERMAFLEET',
  permafleetHeading: 'PERMAFLEET',
  permafleetTagline: 'We’re always online.',
  permafleetIntro: 'Dedicated to giving everyone a group to fly with, PERMAFLEET runs 24/7 public assistance. Security is always on standby, giving us rapid response times to hostile encounters.',
  permafleetDocumentTitle: 'PERMAFLEET — GOON SQUAD',
  permafleetChannelId: '1236721094153732276',
  permafleetChannelName: 'permafleet',
  permafleetInviteUrl: 'https://discord.gg/permafleet',
  permafleetHeroImage: '/hero-quantum.jpg',
  permafleetSquadronsPath: '/operations/PERMAFLEET/squadrons',
  permafleetSquadronsDocumentTitle: 'PERMAFLEET Squadrons — GOON SQUAD',
  permafleetSquadronsDescription: 'Your path to PERMAFLEET membership: join, fly with the fleet, and get selected for a cross-org squadron.',
  permafleetSchedulePath: '/operations/PERMAFLEET/schedule',
  permafleetScheduleDocumentTitle: 'PERMAFLEET Weekly Ops — GOON SQUAD',
  // How PERMAFLEET flies: the standing 24/7 megaparty (components/PermafleetOperate.js). Not in the menu.
  permafleetOperatePath: '/operations/PERMAFLEET/how-we-operate',
  permafleetOperateDocumentTitle: 'How we operate — PERMAFLEET — GOON SQUAD',
  permafleetOperateDescription: 'PERMAFLEET is 24/7 friends to fly with: a standing megaparty drawn from every member org, usually two or three things at once on G00N SQUAD or a member org’s Discord.',
  // How an organization joins the Protectorate (components/PermafleetOnboarding.js).
  permafleetOnboardingPath: '/operations/PERMAFLEET/onboarding',
  permafleetOnboardingDocumentTitle: 'PERMAFLEET Onboarding — GOON SQUAD',
  permafleetOnboardingDescription: 'Bring your organization into the PERMAFLEET Protectorate: open an embassy, tag your pilots, name your officers, and run your own #embassy, public PERMAFLEET voice channel, and Prospect ranks.',
  // Alliance votes, one per member org (services/alliance.js, components/PermafleetVotes.js).
  permafleetVotesPath: '/operations/PERMAFLEET/votes',
  permafleetVotesDocumentTitle: 'PERMAFLEET Votes — GOON SQUAD',
  permafleetVotesDescription: 'Decisions for the PERMAFLEET Protectorate: one vote per member organization, cast by its officers and signed as a Fabric Federation.',
  // The Fabric federations behind alliance votes (components/Federations.js); not in the PERMAFLEET menu.
  federationsPath: '/federations',
  federationsDocumentTitle: 'Federations — GOON SQUAD',
  federationsDescription: 'The Fabric federations behind PERMAFLEET alliance votes: the alliance of member organizations, and each org that decides by its officers.',
  embassyUrl: 'https://discord.com/channels/1190527980120850493/1205022843402977310',
  discordWidgetId: '1190527980120850493',
  discordRosterTitle: 'Discord',
  // Front-page overview; facts, logo, and motto come from the G00N record in organizationsFile.
  overviewSymbol: 'G00N',
  overviewParagraphs: [
    'Friends in most corners of the ’verse, and ears in the rest. We work across the Star Citizen community, mostly out of sight. A core member of the <a href="/operations/PERMAFLEET">PERMAFLEET Protectorate</a>.',
    'Wear the <code>[PERMAFLEET]</code> tag and you fly under our watch — anywhere, at any hour. Most of the time, you won’t even see us.',
    'Membership is by invitation only, and we notice who performs. Start with a <a href="/operations/PERMAFLEET/squadrons#squadron-apply">squadron application</a>, even if you already fly PERMAFLEET, or join PERMAFLEET directly by <a href="https://robertsspaceindustries.com/orgs/PERMAFLEET" target="_blank" rel="noopener noreferrer">applying on RSI</a>.'
  ],
  overviewCreed: 'Esse quam videri.',
  // Google Form behind the one application for every PERMAFLEET squadron (fields: entry ids from the live form).
  squadronApplicationForm: {
    action: 'https://docs.google.com/forms/d/e/1FAIpQLSdNqMmrcUJSSjzzTNzDQBIJ_foCL5m-EBp5nEQNIrlLNXMXVw/formResponse',
    viewUrl: 'https://forms.gle/GvUx3o1MuWtxJifT9',
    fields: [
      { name: 'entry.1263490172', label: 'What is your in-game name (IGN)?', type: 'short', required: true },
      { name: 'entry.1476806575', label: 'Why would you like to apply?', type: 'paragraph', required: true }
    ]
  },
  bitcoinAddress: 'bc1qx5ktkj6utjw3vl43htvn434c9kg89m73lympr0',
  copyright: '&copy; big lol',
  viewport: 'width=500, initial-scale=1'
};

function loadOrganizations (file) {
  try {
    const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
    const organizations = (payload.organizations || [])
      .filter((org) => org && /^[A-Z0-9_]+$/.test(String(org.symbol || '')));
    return { fetchedAt: payload.fetchedAt || null, organizations };
  } catch {
    return { fetchedAt: null, organizations: [] };
  }
}

function loadOperations (file) {
  try {
    const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
    return (payload.operations || []).filter((op) => op && op.id && op.name);
  } catch {
    return [];
  }
}

function loadDownloads (file) {
  try {
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    return (manifest.files || []).filter((f) => f && f.label && /^\/downloads\//.test(String(f.href || '')));
  } catch {
    return [];
  }
}

/**
 * Goon.VC SPA: static site template driven by settings (see settings/local.js site.*).
 * Edit settings to change title, Discord, Bitcoin, footer without touching this file.
 */
class GoonSPA extends FabricSPA {
  _site (key) {
    return this.settings[key] !== undefined ? this.settings[key] : DEFAULTS[key];
  }

  /**
   * Origin and site name for {@link pageMeta.renderMetaTags}.
   * @returns {{ origin: string, name: string }}
   */
  metaSite () {
    return { origin: this._site('siteUrl'), name: this._site('title') };
  }

  /**
   * Browser code compiled from components into `assets/scripts/` by
   * `npm run build`; the pages load it with a deferred `<script>`.
   * @returns {Array<{ src: string, file: string, compile: function(): string, tag: function(): string }>}
   */
  clientScripts () {
    return [
      FabricCalendar,
      MeleeRotationDrill,
      TournamentBracket,
      ClipLibrary,
      ClipTimelineEditor,
      VideosPage,
      MembersPage,
      AdminPage,
      CampaignsPage,
      WaitingPage,
      RsiClaimPage,
      Federations,
      PermafleetVotes,
      Organizations,
      RedArmyPage,
      LeaguesPage,
      MarketPage,
      BountiesPage,
      ShipsPage,
      DiscordPage,
      TournamentsPage
    ].map((component) => component.client);
  }

  /**
   * Link-preview metadata for every route the SPA renders.
   * @returns {Array<{ path: string, title: string, description: string, image: string|null, imageAlt: string, largeImage: boolean }>}
   */
  _qualificationsProps () {
    return {
      lessonsPath: this._site('lessonsPath'),
      lessonsHeading: this._site('lessonsHeading'),
      lessonsIntro: this._site('lessonsIntro'),
      lessonsTitle: this._site('lessonsDocumentTitle'),
      basePath: this._site('qualificationsPath'),
      heading: this._site('qualificationsHeading'),
      intro: this._site('qualificationsIntro'),
      title: this._site('qualificationsDocumentTitle')
    };
  }

  pages () {
    const title = this._site('title');
    const orgData = loadOrganizations(this._site('organizationsFile'));
    const overviewOrg = orgData.organizations.find((org) => org.symbol === this._site('overviewSymbol')) || {};
    const hero = this._site('permafleetHeroImage');
    const logo = { image: overviewOrg.logoUrl || '/apple-touch-icon.png', imageAlt: `${title} logo`, largeImage: false };
    const permafleet = { image: hero, imageAlt: 'PERMAFLEET', largeImage: true };
    const page = (path, documentTitle, description, image = logo) => Object.assign({ path, title: documentTitle, description }, image);
    return [
      page('/', title, this._site('homeDescription')),
      page(this._site('loginPath'), this._site('loginDocumentTitle'), this._site('loginDescription')),
      page(this._site('rsiClaimPath'), this._site('rsiClaimDocumentTitle'), this._site('rsiClaimDescription')),
      page(this._site('waitingPath'), this._site('waitingDocumentTitle'), this._site('waitingDescription')),
      page(this._site('membersPath'), this._site('membersDocumentTitle'), this._site('membersDescription')),
      page(this._site('adminPath'), this._site('adminDocumentTitle'), this._site('adminDescription')),
      page(this._site('campaignsPath'), this._site('campaignsDocumentTitle'), this._site('campaignsDescription')),
      page(this._site('eventsPath'), this._site('eventsDocumentTitle'), this._site('eventsIntro')),
      page(this._site('operationsPath'), this._site('operationsDocumentTitle'), this._site('operationsIntro')),
      page(this._site('idlerpgPath'), this._site('idlerpgDocumentTitle'), this._site('idlerpgIntro')),
      page(this._site('organizationsPath'), this._site('organizationsDocumentTitle'), this._site('organizationsIntro'), permafleet),
      page(this._site('redArmyPath'), this._site('redArmyDocumentTitle'), this._site('redArmyIntro')),
      page(this._site('resourcesPath'), this._site('resourcesDocumentTitle'), this._site('resourcesIntro')),
      page(this._site('gooncitizenPath'), this._site('gooncitizenDocumentTitle'), `${this._site('gooncitizenTagline')} ${this._site('gooncitizenSummary')}`),
      page(this._site('passportPath'), this._site('passportDocumentTitle'), `${this._site('passportTagline')} ${this._site('passportSummary')}`),
      page(this._site('leaderboardPath'), this._site('leaderboardDocumentTitle'), this._site('leaderboardDescription')),
      ...ToolsPage.validTools(this._site('tools')).map((tool) => page(
        ToolsPage.toolPath(tool, this._site('resourcesPath')),
        `${tool.name} — ${title}`,
        tool.summary || tool.tagline || tool.name
      )),
      ...QualificationsPage.pages(this._qualificationsProps()).map((entry) => page(entry.path, entry.title, entry.description)),
      page(this._site('drillsPath'), this._site('drillsDocumentTitle'), this._site('drillsIntro')),
      ...DrillsPage.validDrills(this._site('drills')).map((drill) => page(
        DrillsPage.drillPath(drill, this._site('drillsPath')),
        `${drill.name} — ${title}`,
        drill.summary || drill.tagline || drill.name
      )),
      page(this._site('tournamentsPath'), this._site('tournamentsDocumentTitle'), this._site('tournamentsIntro')),
      page(this._site('leaguesPath'), this._site('leaguesDocumentTitle'), this._site('leaguesIntro')),
      page(this._site('clipsPath'), this._site('clipsDocumentTitle'), this._site('clipsIntro')),
      page(this._site('videosPath'), this._site('videosDocumentTitle'), this._site('videosIntro')),
      page(this._site('marketPath'), this._site('marketDocumentTitle'), this._site('marketIntro')),
      page(`${this._site('marketPath')}/mine`, this._site('marketMineDocumentTitle'), this._site('marketMineDescription')),
      page(this._site('bountiesPath'), this._site('bountiesDocumentTitle'), this._site('bountiesDescription')),
      page(this._site('shipsPath'), this._site('shipsDocumentTitle'), this._site('shipsDescription')),
      page(this._site('discordPath'), this._site('discordDocumentTitle'), this._site('discordDescription')),
      page(ClipsPage.timelinePath(this._site('clipsPath')), this._site('clipsTimelineDocumentTitle'), this._site('clipsTimelineDescription')),
      page(this._site('permafleetPath'), this._site('permafleetDocumentTitle'), `${this._site('permafleetTagline')} ${this._site('permafleetIntro')}`, permafleet),
      page(this._site('permafleetSchedulePath'), this._site('permafleetScheduleDocumentTitle'), 'The PERMAFLEET weekly schedule: day themes, training, and operations across the Protectorate.', permafleet),
      page(this._site('permafleetSquadronsPath'), this._site('permafleetSquadronsDocumentTitle'), this._site('permafleetSquadronsDescription'), permafleet),
      page(this._site('permafleetOperatePath'), this._site('permafleetOperateDocumentTitle'), this._site('permafleetOperateDescription'), permafleet),
      page(this._site('permafleetOnboardingPath'), this._site('permafleetOnboardingDocumentTitle'), this._site('permafleetOnboardingDescription'), permafleet),
      page(this._site('permafleetVotesPath'), this._site('permafleetVotesDocumentTitle'), this._site('permafleetVotesDescription'), permafleet),
      page(this._site('federationsPath'), this._site('federationsDocumentTitle'), this._site('federationsDescription'), permafleet),
      ...PermafleetSquadrons.pageEntries(this._site('permafleetSquadronsPath')).map((entry) => page(
        entry.path,
        `${entry.name} — ${title}`,
        entry.description,
        permafleet
      ))
    ].concat(orgData.organizations.map((org) => {
      const name = org.displayName || org.name || org.symbol;
      const image = org.bannerUrl
        ? { image: org.bannerUrl, imageAlt: `${name} banner`, largeImage: true }
        : { image: org.logoUrl || logo.image, imageAlt: `${name} logo`, largeImage: false };
      return page(
        Organizations.organizationPath(org, this._site('organizationsPath')),
        `${name} — ${title}`,
        (org.intro || []).join(' ') || `${name}, a member organization of the PERMAFLEET Protectorate.`,
        image
      );
    }));
  }

  /**
   * Build the full HTML document from config (settings/local.js site.*).
   * @param {string} [html=''] - Ignored; output is static. Kept for API compatibility.
   * @returns {string} Full document string.
   */
  _renderWith (html = '') {
    const title = this._site('title');
    const heading = this._site('heading');
    const joinLabel = this._site('joinLabel');
    const joinUrl = this._site('joinUrl');
    const loginLabel = this._site('loginLabel');
    const loginPath = this._site('loginPath');
    const loginTitleJson = JSON.stringify(this._site('loginDocumentTitle'));
    const rsiClaimPath = this._site('rsiClaimPath');
    const waitingPath = this._site('waitingPath');
    const membersPath = this._site('membersPath');
    const adminPath = this._site('adminPath');
    const campaignsPath = this._site('campaignsPath');
    const eventsPath = this._site('eventsPath');
    const eventsTitleJson = JSON.stringify(this._site('eventsDocumentTitle'));
    const operationsPath = this._site('operationsPath');
    const idlerpgPath = this._site('idlerpgPath');
    const idlerpgTitleJson = JSON.stringify(this._site('idlerpgDocumentTitle'));
    const organizationsPath = this._site('organizationsPath');
    const organizationsTitleJson = JSON.stringify(this._site('organizationsDocumentTitle'));
    const redArmyPath = this._site('redArmyPath');
    const redArmyTitleJson = JSON.stringify(this._site('redArmyDocumentTitle'));
    const orgData = loadOrganizations(this._site('organizationsFile'));
    const orgPathPattern = '^' + organizationsPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/([^/]+)$';
    const resourcesPath = this._site('resourcesPath');
    const resourcesTitleJson = JSON.stringify(this._site('resourcesDocumentTitle'));
    const gooncitizenPath = this._site('gooncitizenPath');
    const gooncitizenTitleJson = JSON.stringify(this._site('gooncitizenDocumentTitle'));
    const passportPath = this._site('passportPath');
    const passportTitleJson = JSON.stringify(this._site('passportDocumentTitle'));
    const leaderboardPath = this._site('leaderboardPath');
    const leaderboardTitleJson = JSON.stringify(this._site('leaderboardDocumentTitle'));
    const leaderboardChannelUrl = this._site('leaderboardChannelUrl');
    const drillsPath = this._site('drillsPath');
    const drillsTitleJson = JSON.stringify(this._site('drillsDocumentTitle'));
    const tournamentsPath = this._site('tournamentsPath');
    const tournamentsTitleJson = JSON.stringify(this._site('tournamentsDocumentTitle'));
    const leaguesPath = this._site('leaguesPath');
    const leaguesTitleJson = JSON.stringify(this._site('leaguesDocumentTitle'));
    const clipsPath = this._site('clipsPath');
    const clipsTitleJson = JSON.stringify(this._site('clipsDocumentTitle'));
    const videosPath = this._site('videosPath');
    const marketPath = this._site('marketPath');
    const bountiesPath = this._site('bountiesPath');
    const shipsPath = this._site('shipsPath');
    const discordPath = this._site('discordPath');
    const marketTitleJson = JSON.stringify(this._site('marketDocumentTitle'));
    const permafleetPath = this._site('permafleetPath');
    const permafleetTitleJson = JSON.stringify(this._site('permafleetDocumentTitle'));
    const permafleetInviteUrl = this._site('permafleetInviteUrl');
    const schedulePath = this._site('permafleetSchedulePath');
    const scheduleTitleJson = JSON.stringify(this._site('permafleetScheduleDocumentTitle'));
    const squadronsPath = this._site('permafleetSquadronsPath');
    const squadronsTitleJson = JSON.stringify(this._site('permafleetSquadronsDocumentTitle'));
    const operatePath = this._site('permafleetOperatePath');
    const operateTitleJson = JSON.stringify(this._site('permafleetOperateDocumentTitle'));
    const onboardingPath = this._site('permafleetOnboardingPath');
    const onboardingTitleJson = JSON.stringify(this._site('permafleetOnboardingDocumentTitle'));
    const votesPath = this._site('permafleetVotesPath');
    const votesTitleJson = JSON.stringify(this._site('permafleetVotesDocumentTitle'));
    const federationsPath = this._site('federationsPath');
    const federationsTitleJson = JSON.stringify(this._site('federationsDocumentTitle'));
    const titleJson = JSON.stringify(title);
    const widgetId = this._site('discordWidgetId');
    const bitcoinAddress = this._site('bitcoinAddress');
    const copyright = this._site('copyright');
    const viewport = this._site('viewport');
    const alliance = SiteHeader.renderAlliance(permafleetPath);
    const headerHtml = SiteHeader.render({
      heading,
      nav: [
        { href: eventsPath, label: escapeHtml(this._site('eventsLabel')) },
        { href: resourcesPath, label: escapeHtml(this._site('resourcesLabel')) },
        { href: permafleetPath, label: escapeHtml(this._site('allianceLabel')) },
        FEATURES.headerLogin ? { href: loginPath, label: 'Login' } : null
      ].filter(Boolean)
    });
    const overviewOrg = orgData.organizations.find((org) => org.symbol === this._site('overviewSymbol')) || {};
    const homeMainHtml = HomePage.render({
      overview: {
        name: overviewOrg.displayName || overviewOrg.name || title,
        logoUrl: overviewOrg.logoUrl,
        facts: [
          overviewOrg.model,
          overviewOrg.focus && [overviewOrg.focus.primary, overviewOrg.focus.secondary].filter(Boolean).join(' / '),
          overviewOrg.recruiting ? 'Recruiting' : null
        ],
        paragraphs: this._site('overviewParagraphs'),
        creed: this._site('overviewCreed'),
        motto: [].concat(overviewOrg.manifesto || [], overviewOrg.charter || []).slice(0, 2),
        actions: [
          { label: 'Apply for a squadron', href: PermafleetSquadrons.applyPath(squadronsPath) },
          overviewOrg.symbol ? { label: 'Org profile', href: Organizations.organizationPath(overviewOrg, organizationsPath) } : null,
          { label: 'Events', href: eventsPath }
        ].filter(Boolean)
      },
      discordTitle: this._site('discordRosterTitle'),
      joinUrl,
      joinLabel,
      loginPath,
      loginLabel,
      bitcoinAddress,
      alliance,
      copyright
    });
    const loginMainHtml = Login.render({ title: loginLabel, joinUrl });
    const loginScript = Login.script({ path: loginPath, waitingPath, membersPath, adminPath });
    const eventsMainHtml = EventsPage.render({
      description: this._site('eventsIntro'),
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const eventsScript = EventsPage.script();
    const operationsScript = OperationsIndex.script();
    const operationsTitleJson = JSON.stringify(this._site('operationsDocumentTitle'));
    const hasMetrics = (op) => !!op && Array.isArray(op.metrics) && op.metrics.length > 0;
    const crossOrgOperations = loadOperations(this._site('operationsFile'));
    const permafleetOperation = crossOrgOperations.find((op) => op.id === 'permafleet');
    const operationsMainHtml = OperationsIndex.render({
      heading: escapeHtml(this._site('operationsHeading')),
      intro: escapeHtml(this._site('operationsIntro')),
      operations: [{
        id: 'permafleet',
        name: this._site('permafleetHeading'),
        path: permafleetPath,
        tagline: this._site('permafleetTagline'),
        summary: this._site('permafleetIntro'),
        links: [
          { label: 'Weekly schedule', href: schedulePath },
          { label: 'Join on Discord', href: permafleetInviteUrl }
        ],
        metrics: hasMetrics(permafleetOperation)
      }].concat(crossOrgOperations.filter((op) => op !== permafleetOperation).map((op) => ({
        id: op.id,
        name: op.name,
        path: op.path || `${permafleetPath}#${op.id}`,
        tagline: op.role,
        summary: op.summary,
        links: op.links,
        metrics: hasMetrics(op)
      })), this._site('operations') || []),
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const idlerpgMainHtml = IdleRPGPage.render({
      heading: escapeHtml(this._site('idlerpgHeading')),
      intro: escapeHtml(this._site('idlerpgIntro')),
      resourcesPath,
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const idlerpgScript = IdleRPGPage.script();
    const idlerpgPlayerMainHtml = IdleRPGPlayerPage.render({
      idlerpgPath,
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const idlerpgPlayerScript = IdleRPGPlayerPage.script({
      idlerpgPath,
      titleSuffix: ` — ${this._site('idlerpgDocumentTitle')}`
    });
    const resourcesMainHtml = Resources.render({
      heading: escapeHtml(this._site('resourcesHeading')),
      intro: escapeHtml(this._site('resourcesIntro')),
      hero: this._site('resourcesHero') === null ? {
        eyebrow: 'New · Pre-release',
        name: 'Fabric Passport',
        path: passportPath,
        image: this._site('passportImage'),
        tagline: this._site('passportTagline'),
        summary: `${this._site('passportSummary')} Download it as a ZIP or a signed CRX.`,
        openLabel: 'Get Passport',
        links: [{ label: 'Sign in', href: loginPath }]
      } : this._site('resourcesHero'),
      resources: [{
        name: 'GoonCitizen',
        path: gooncitizenPath,
        tagline: this._site('gooncitizenTagline'),
        summary: this._site('gooncitizenSummary'),
        links: [{ label: 'Source on GitHub', href: this._site('gooncitizenRepoUrl') }]
      }, {
        name: 'Fabric Passport',
        path: passportPath,
        tagline: this._site('passportTagline'),
        summary: this._site('passportSummary'),
        openLabel: 'Get Passport'
      }, {
        name: 'Developers',
        path: this._site('developersPath'),
        tagline: 'A field guide to building on Fabric.',
        summary: 'How the Fabric projects behind GoonCitizen, Hub, and Passport fit together, and how to run all of them from source.',
        openLabel: 'Developer briefing'
      }, {
        name: 'Drills',
        path: drillsPath,
        tagline: 'Flight training you can run on a second screen.',
        summary: this._site('drillsIntro')
      }].concat(ToolsPage.validTools(this._site('tools')).map((tool) => ({
        name: tool.name,
        path: ToolsPage.toolPath(tool, resourcesPath),
        tagline: tool.tagline,
        summary: tool.summary,
        openLabel: tool.openLabel
      })), [{
        name: 'Tournaments',
        path: tournamentsPath,
        tagline: 'Single and double elimination brackets, best of n, with every result on record.',
        summary: this._site('tournamentsIntro'),
        openLabel: 'Tournaments'
      }, {
        name: 'Leagues',
        path: leaguesPath,
        tagline: 'Perpetual and seasonal duel ladders, Elo-rated.',
        summary: this._site('leaguesIntro'),
        openLabel: 'Leagues'
      }, {
        name: 'Clips',
        path: clipsPath,
        tagline: this._site('clipsTagline'),
        summary: 'Every clip and screenshot from our Discord, grouped by when it was recorded so every angle of a fight sits side by side. Cut them into a film; the render credits each pilot and links back to the Discord post.',
        openLabel: 'Clips'
      }, {
        name: 'Videos',
        path: videosPath,
        tagline: 'Every film cut from our clips, draft or rendered.',
        summary: this._site('videosIntro'),
        openLabel: 'Videos'
      }, {
        name: 'Market',
        path: marketPath,
        tagline: this._site('marketTagline'),
        summary: this._site('marketIntro'),
        openLabel: 'Market',
        links: [{ label: 'Add /market to your Discord', href: this._site('marketInstallPath') }]
      }, {
        name: 'Bounties',
        path: bountiesPath,
        tagline: 'A price in aUEC on a pilot. Kill them and the poster pays you in game.',
        summary: this._site('bountiesDescription'),
        openLabel: 'Bounties'
      }, {
        name: 'Discord',
        path: this._site('discordPath'),
        tagline: 'Slash commands for the goon.vc bot.',
        summary: this._site('discordDescription'),
        openLabel: 'Commands'
      }, {
        name: '1v1 Leaderboard',
        path: leaderboardPath,
        tagline: 'The standing dogfight ladder, synced from #1v1-challenges.',
        summary: 'Anyone can challenge anyone, including pilots from other orgs.',
        openLabel: 'Leaderboard',
        links: [{ label: 'Challenge someone', href: leaderboardChannelUrl }]
      }, {
        id: 'idlerpg-card',
        name: this._site('idlerpgHeading'),
        path: idlerpgPath,
        tagline: this._site('idlerpgTagline'),
        summary: this._site('idlerpgIntro'),
        openLabel: 'Players & statistics',
        presence: true
      }].concat(this._site('resources') || [])),
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const gooncitizenMainHtml = Resources.renderGoonCitizen({
      resourcesPath,
      tagline: this._site('gooncitizenTagline'),
      summary: this._site('gooncitizenSummary'),
      downloads: (this._site('gooncitizenDownloads') || []).length
        ? this._site('gooncitizenDownloads')
        : loadDownloads(this._site('gooncitizenManifest')),
      repoUrl: this._site('gooncitizenRepoUrl'),
      discordUrl: joinUrl,
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const passportMainHtml = Resources.renderPassport({
      resourcesPath,
      tagline: this._site('passportTagline'),
      summary: this._site('passportSummary'),
      image: this._site('passportImage'),
      extensionId: this._site('passportExtensionId'),
      downloads: (this._site('passportDownloads') || []).length
        ? this._site('passportDownloads')
        : loadDownloads(this._site('passportManifest')),
      loginPath,
      developersPath: this._site('developersPath'),
      discordUrl: joinUrl,
      loginLabel,
      alliance,
      copyright
    });
    const leaderboardMainHtml = DuelLeaderboard.render({
      path: leaderboardPath,
      resourcesPath,
      channelUrl: leaderboardChannelUrl,
      joinUrl,
      tournamentsPath,
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const toolMainsHtml = ToolsPage.renderTools({
      basePath: resourcesPath,
      tools: this._site('tools'),
      siteTitle: title,
      loginPath,
      loginLabel,
      alliance,
      copyright
    });
    const drillsProps = {
      heading: escapeHtml(this._site('drillsHeading')),
      intro: escapeHtml(this._site('drillsIntro')),
      basePath: drillsPath,
      drills: this._site('drills'),
      siteTitle: title,
      loginPath,
      loginLabel,
      alliance,
      copyright
    };
    const qualificationsProps = Object.assign(this._qualificationsProps(), { loginPath, loginLabel, alliance, copyright });
    const qualificationsMainHtml = QualificationsPage.render(qualificationsProps);
    const qualificationsScript = QualificationsPage.script(qualificationsProps);
    const drillsMainHtml = DrillsPage.render(drillsProps);
    const drillMainsHtml = DrillsPage.renderDrills(drillsProps);
    const drillsScript = DrillsPage.script(drillsProps);
    const tournamentsProps = {
      heading: escapeHtml(this._site('tournamentsHeading')),
      intro: escapeHtml(this._site('tournamentsIntro')),
      basePath: tournamentsPath,
      siteTitle: title,
      loginPath,
      loginLabel,
      alliance,
      copyright
    };
    const tournamentsMainHtml = TournamentsPage.render(tournamentsProps);
    const tournamentMainsHtml = TournamentsPage.renderTournaments(tournamentsProps);
    const tournamentsScript = TournamentsPage.script(tournamentsProps);
    const leaguesProps = {
      heading: escapeHtml(this._site('leaguesHeading')),
      intro: escapeHtml(this._site('leaguesIntro')),
      basePath: leaguesPath,
      siteTitle: title,
      loginPath,
      loginLabel,
      alliance,
      copyright
    };
    const leaguesMainHtml = LeaguesPage.render(leaguesProps);
    const leagueMainHtml = LeaguesPage.renderLeague(leaguesProps);
    const leaguesScript = LeaguesPage.script(leaguesProps);
    const clipsProps = {
      heading: escapeHtml(this._site('clipsHeading')),
      intro: escapeHtml(this._site('clipsIntro')),
      basePath: clipsPath,
      loginPath,
      loginLabel,
      alliance,
      copyright
    };
    const clipsMainHtml = ClipsPage.render(clipsProps);
    const clipTimelineMainHtml = ClipsPage.renderTimeline(clipsProps);
    const clipProjectMainHtml = ClipsPage.renderProject(clipsProps);
    const clipsScript = ClipsPage.script(clipsProps);
    const videosMainHtml = VideosPage.render({
      heading: escapeHtml(this._site('videosHeading')),
      intro: escapeHtml(this._site('videosIntro')),
      basePath: videosPath,
      clipsPath,
      loginPath
    });
    const marketProps = {
      heading: escapeHtml(this._site('marketHeading')),
      intro: escapeHtml(this._site('marketIntro')),
      greyMarket: escapeHtml(this._site('marketGreyMarket')),
      basePath: marketPath,
      installPath: this._site('marketInstallPath'),
      siteTitle: title,
      loginPath,
      loginLabel,
      alliance,
      copyright
    };
    const orgProps = {
      heading: escapeHtml(this._site('organizationsHeading')),
      intro: escapeHtml(this._site('organizationsIntro')),
      basePath: organizationsPath,
      organizations: orgData.organizations,
      fetchedAt: orgData.fetchedAt,
      embassyUrl: joinUrl,
      onboardingPath,
      redArmyPath,
      allianceName: this._site('permafleetHeading'),
      alliancePath: permafleetPath,
      loginPath,
      loginLabel,
      alliance,
      copyright
    };
    const organizationsMainHtml = Organizations.render(orgProps);
    const redArmyMainHtml = RedArmyPage.render({
      heading: escapeHtml(this._site('redArmyHeading')),
      intro: escapeHtml(this._site('redArmyIntro')),
      organizationsPath,
      onboardingPath,
      loginPath,
      loginLabel,
      copyright
    });
    const organizationMainsHtml = orgData.organizations
      .map((org) => Organizations.renderOrganization(org, orgProps))
      .join('\n');
    const applicationHtml = SquadronApplication.render({
      id: 'squadron-application',
      form: this._site('squadronApplicationForm')
    });
    const applicationScript = applicationHtml
      ? SquadronApplication.script({
        id: 'squadron-application',
        successText: 'Application sent. Leadership reviews every application; watch Discord for a reply.'
      })
      : '';
    const squadronProps = {
      basePath: squadronsPath,
      inviteUrl: permafleetInviteUrl,
      schedulePath,
      title,
      applicationHtml,
      extras: Object.fromEntries((this._site('leaderboardSquadrons') || []).map((id) => [id, DuelLeaderboard.renderEmbed({
        id,
        path: leaderboardPath,
        channelUrl: leaderboardChannelUrl
      })]))
    };
    const squadronsMainHtml = PermafleetSquadrons.render(squadronProps);
    const squadronMainsHtml = PermafleetSquadrons.SQUADRONS
      .map((squadron) => PermafleetSquadrons.renderSquadron(squadron, squadronProps))
      .join('\n');
    const operateMainHtml = PermafleetOperate.render({
      joinUrl: permafleetInviteUrl,
      embassyUrl: this._site('embassyUrl'),
      permafleetPath,
      schedulePath,
      squadronsPath,
      onboardingPath
    });
    const onboardingMainHtml = PermafleetOnboarding.render({
      joinUrl,
      embassyUrl: this._site('embassyUrl'),
      botInviteUrl: '/services/discord/invite',
      schedulePath,
      squadronsPath,
      organizationsPath,
      memberOrgs: orgData.organizations.map((org) => ({
        name: org.displayName || org.name,
        symbol: org.symbol,
        href: Organizations.organizationPath(org, organizationsPath)
      }))
    });
    const votesProps = { basePath: votesPath, loginPath, onboardingPath, siteTitle: title };
    const votesMainHtml = PermafleetVotes.render(votesProps);
    const voteMainHtml = PermafleetVotes.renderProposal(votesProps);
    const federationsProps = { basePath: federationsPath, votesPath, siteTitle: title };
    const federationsMainHtml = Federations.render(federationsProps);
    const federationMainHtml = Federations.renderFederation(federationsProps);
    const permafleetMainHtml = PermafleetOperation.render({
      squadronsPath,
      operatePath,
      onboardingPath,
      memberOrgs: orgData.organizations.length
        ? orgData.organizations.map((org) => ({
          name: org.displayName || org.name,
          symbol: org.symbol,
          logoUrl: org.logoUrl,
          members: org.members,
          href: Organizations.organizationPath(org, organizationsPath)
        }))
        : null,
      organizationsPath,
      redArmyPath,
      heading: escapeHtml(this._site('permafleetHeading')),
      tagline: escapeHtml(this._site('permafleetTagline')),
      intro: escapeHtml(this._site('permafleetIntro')),
      inviteUrl: permafleetInviteUrl,
      hotlineUrl: joinUrl,
      schedulePath,
      bitcoinAddress,
      copyright
    });
    const scheduleMainHtml = PermafleetSchedule.render();
    const permafleetHeaderHtml = PermafleetHeader.render({
      heading: escapeHtml(this._site('permafleetHeading')),
      homeLabel: escapeHtml(title),
      permafleetPath,
      schedulePath,
      squadronsPath,
      organizationsPath,
      inviteUrl: permafleetInviteUrl
    });
    const allianceGuildIds = orgDiscord.guildIds(allianceRoster);
    if (widgetId && !allianceGuildIds.includes(String(widgetId))) allianceGuildIds.unshift(String(widgetId));
    const permafleetScript = PermafleetOperation.script({
      guildIds: allianceGuildIds,
      guildId: widgetId,
      inviteUrl: permafleetInviteUrl
    });

    return `<!doctype html>
<html>
  <head>
    <title>${escapeHtml(title)}</title>
    ${pageMeta.renderMetaTags(this.pages()[0], this.metaSite())}
    <link rel="icon" href="/favicon.ico" sizes="48x48">
    <link rel="icon" href="/favicon.png" type="image/png" sizes="175x175">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <meta name="theme-color" content="#520002">
    <meta name="viewport" content="${viewport}" />
    <link rel="stylesheet" href="/fonts/fonts.css">
    <style type="text/css">
      body { background: #333; color: #ddd; font-family: "Rajdhani", sans-serif; font-size: 17px; font-weight: 500; text-align: center; }
      button, input { font-family: inherit; }
      h1, h2, h3 { font-family: "Bungee", sans-serif; font-weight: 400; font-style: normal; }
      a { color: #fff; }
      footer, footer > div { padding-top: 1em; }
      footer { text-align: center; }
      .footer-login-button, .goon-button {
        background: transparent;
        border: 2px solid #fff;
        border-radius: 8px;
        color: #fff;
        cursor: pointer;
        display: inline-block;
        font-family: "Bungee", sans-serif;
        font-size: 1em;
        letter-spacing: 0.1em;
        padding: 0.5em 0.9em;
        text-decoration: none;
      }
      .footer-login-button:hover, .goon-button:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); }
      .footer-login-button.footer-member { align-items: center; display: inline-flex; gap: 0.6em; letter-spacing: 0.04em; text-align: left; }
      .footer-member img { border-radius: 50%; height: 36px; width: 36px; }
      .site-member-footer { position: relative; z-index: 3; }
      .footer-member strong { display: block; font-weight: 400; max-width: 14em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .footer-member small { color: #bbb; display: block; font-family: Arial, sans-serif; font-size: 0.7em; letter-spacing: 0.08em; }
      .goon-button:disabled { cursor: default; opacity: 0.45; }
      .page-back { text-align: center; margin-bottom: 1.5em; }
${SiteHeader.styles()}
${PermafleetHeader.styles()}
${HomePage.styles()}
${PermafleetOperation.styles({ heroImage: this._site('permafleetHeroImage') })}
${PermafleetSchedule.styles()}
${PermafleetSquadrons.styles()}
${PermafleetOperate.styles()}
${PermafleetOnboarding.styles()}
${PermafleetVotes.styles()}
${Federations.styles()}
${Login.styles()}
${RsiClaimPage.styles()}
${WaitingPage.styles()}
${MembersPage.styles()}
${AdminPage.styles()}
${EventsPage.styles()}
${OperationsIndex.styles()}
${IdleRPGPage.styles()}
${IdleRPGPlayerPage.styles()}
${Organizations.styles()}
${RedArmyPage.styles()}
${Resources.styles()}
${ToolsPage.styles()}
${DrillsPage.styles()}
${QualificationsPage.styles()}
${TournamentsPage.styles()}
${LeaguesPage.styles()}
${DuelLeaderboard.styles()}
${ClipsPage.styles()}
${MarketPage.styles()}
${BountiesPage.styles()}
${ShipsPage.styles()}
${VideosPage.styles()}
${DiscordPage.styles()}
    </style>
  </head>
  <body>
    ${headerHtml}
    ${permafleetHeaderHtml}
    ${homeMainHtml}
    ${loginMainHtml}
    ${RsiClaimPage.render({ path: rsiClaimPath, loginPath, joinUrl })}
    ${WaitingPage.render({ path: waitingPath, loginPath, joinUrl, eventsPath, squadronsPath, rsiClaimPath })}
    ${MembersPage.render({ path: membersPath, loginPath, waitingPath, rsiClaimPath })}
    ${AdminPage.render({ path: adminPath, loginPath, campaignsPath })}
    ${CampaignsPage.render({ path: campaignsPath, loginPath })}
    ${eventsMainHtml}
    ${operationsMainHtml}
    ${idlerpgMainHtml}
    ${idlerpgPlayerMainHtml}
    ${organizationsMainHtml}
${organizationMainsHtml}
    ${redArmyMainHtml}
    ${resourcesMainHtml}
    ${gooncitizenMainHtml}
    ${passportMainHtml}
    ${leaderboardMainHtml}
${toolMainsHtml}
    ${drillsMainHtml}
${qualificationsMainHtml}
${drillMainsHtml}
    ${tournamentsMainHtml}
${tournamentMainsHtml}
    ${leaguesMainHtml}
    ${leagueMainHtml}
    ${clipsMainHtml}
    ${clipTimelineMainHtml}
    ${clipProjectMainHtml}
    ${MarketPage.render(marketProps)}
    ${MarketPage.renderListing(marketProps)}
    ${MarketPage.renderSeller(marketProps)}
    ${MarketPage.renderOrder(marketProps)}
    ${MarketPage.renderMine(marketProps)}
    ${BountiesPage.render({ path: bountiesPath, loginPath, rsiPath: rsiClaimPath })}
    ${ShipsPage.render({ path: shipsPath })}
    ${videosMainHtml}
    ${DiscordPage.render({ loginPath, invitePath: '/services/discord/invite', installPath: this._site('marketInstallPath') })}
    ${permafleetMainHtml}
    ${scheduleMainHtml}
    ${squadronsMainHtml}
${squadronMainsHtml}
    ${operateMainHtml}
    ${onboardingMainHtml}
    ${votesMainHtml}
    ${voteMainHtml}
    ${federationsMainHtml}
    ${federationMainHtml}
    ${Login.footer({ loginPath, loginLabel })}
    <script type="text/javascript">
      (function () {
        var loginPath = ${JSON.stringify(loginPath)};
        var permafleetPath = ${JSON.stringify(permafleetPath)};
        var schedulePath = ${JSON.stringify(schedulePath)};
        var squadronsPath = ${JSON.stringify(squadronsPath)};
        var path = (window.location.pathname || '/').replace(/\\/+$/, '') || '/';
        if (path.toLowerCase() === permafleetPath.toLowerCase() && /^#[a-z0-9-]+$/i.test(window.location.hash)) {
          var movedSquadron = document.getElementById('squadron-' + window.location.hash.slice(1).toLowerCase());
          if (movedSquadron) {
            window.location.replace(movedSquadron.getAttribute('data-path'));
            return;
          }
        }
        var isLogin = path === loginPath;
        var isRsiClaim = path.toLowerCase() === ${JSON.stringify(rsiClaimPath.toLowerCase())};
        var isWaiting = path.toLowerCase() === ${JSON.stringify(waitingPath.toLowerCase())};
        var isMembers = path.toLowerCase() === ${JSON.stringify(membersPath.toLowerCase())};
        var isMember = path.toLowerCase().indexOf(${JSON.stringify(membersPath.toLowerCase() + '/')}) === 0;
        var isAdmin = path.toLowerCase() === ${JSON.stringify(adminPath.toLowerCase())};
        var isCampaigns = path.toLowerCase() === ${JSON.stringify(campaignsPath.toLowerCase())};
        var isEvents = path.toLowerCase() === ${JSON.stringify(eventsPath.toLowerCase())};
        var isOperations = path.toLowerCase() === ${JSON.stringify(operationsPath.toLowerCase())};
        var isIdleRPG = path.toLowerCase() === ${JSON.stringify(idlerpgPath.toLowerCase())};
        var idlerpgPlayerEl = path.toLowerCase().indexOf(${JSON.stringify(IdleRPGPlayerPage.playersPath(idlerpgPath).toLowerCase() + '/')}) === 0
          ? document.getElementById('idlerpg-player-page')
          : null;
        var isOrganizations = path.toLowerCase() === ${JSON.stringify(organizationsPath.toLowerCase())};
        var isRedArmy = path.toLowerCase() === ${JSON.stringify(redArmyPath.toLowerCase())};
        var orgMatch = new RegExp(${JSON.stringify(orgPathPattern)}, 'i').exec(path);
        var orgEl = orgMatch ? document.getElementById('org-' + decodeURIComponent(orgMatch[1]).toUpperCase()) : null;
        var isResources = path.toLowerCase() === ${JSON.stringify(resourcesPath.toLowerCase())};
        var isGoonCitizen = path.toLowerCase() === ${JSON.stringify(gooncitizenPath.toLowerCase())};
        var isPassport = path.toLowerCase() === ${JSON.stringify(passportPath.toLowerCase())};
        var isLeaderboard = path.toLowerCase() === ${JSON.stringify(leaderboardPath.toLowerCase())};
        var toolEl = null;
        document.querySelectorAll('.tool-page').forEach(function (el) {
          if (el.getAttribute('data-path') === path.toLowerCase()) toolEl = el;
        });
        var qualEl = null;
        document.querySelectorAll('.qual-page').forEach(function (el) {
          if (el.getAttribute('data-path') === path.toLowerCase()) qualEl = el;
        });
        var isDrills = path.toLowerCase() === ${JSON.stringify(drillsPath.toLowerCase())};
        var drillEl = null;
        document.querySelectorAll('.drill-page').forEach(function (el) {
          if (el.getAttribute('data-path') === path.toLowerCase()) drillEl = el;
        });
        var isTournaments = path.toLowerCase() === ${JSON.stringify(tournamentsPath.toLowerCase())};
        var tournamentEl = path.toLowerCase().indexOf(${JSON.stringify(tournamentsPath.toLowerCase() + '/')}) === 0
          ? document.getElementById('tournament-page')
          : null;
        var isLeagues = path.toLowerCase() === ${JSON.stringify(leaguesPath.toLowerCase())};
        var leagueEl = path.toLowerCase().indexOf(${JSON.stringify(leaguesPath.toLowerCase() + '/')}) === 0
          ? document.getElementById('league-page')
          : null;
        var isClips = path.toLowerCase() === ${JSON.stringify(clipsPath.toLowerCase())};
        var isClipTimeline = path.toLowerCase() === ${JSON.stringify(ClipsPage.timelinePath(clipsPath).toLowerCase())};
        var clipProjectEl = path.toLowerCase().indexOf(${JSON.stringify(clipsPath.toLowerCase() + '/projects/')}) === 0
          ? document.getElementById('clip-project-page')
          : null;
        var marketBase = ${JSON.stringify(marketPath.toLowerCase())};
        var marketRest = path.toLowerCase().indexOf(marketBase + '/') === 0 ? path.toLowerCase().slice(marketBase.length + 1).split('/') : null;
        var isMarket = path.toLowerCase() === marketBase;
        var marketEl = isMarket ? document.getElementById('market-page')
          : !marketRest ? null
          : marketRest.length === 1 && marketRest[0] === 'mine' ? document.getElementById('market-mine-page')
          : marketRest.length === 2 && marketRest[0] === 'listings' ? document.getElementById('market-listing-page')
          : marketRest.length === 2 && marketRest[0] === 'sellers' ? document.getElementById('market-seller-page')
          : marketRest.length === 2 && marketRest[0] === 'orders' ? document.getElementById('market-order-page')
          : null;
        var isDiscord = path.toLowerCase() === ${JSON.stringify(discordPath.toLowerCase())};
        var bountiesBase = ${JSON.stringify(bountiesPath.toLowerCase())};
        var isBounties = path.toLowerCase() === bountiesBase;
        var isShips = path.toLowerCase() === ${JSON.stringify(shipsPath.toLowerCase())};
        var isVideos = path.toLowerCase() === ${JSON.stringify(videosPath.toLowerCase())};
        var videoEl = path.toLowerCase().indexOf(${JSON.stringify(videosPath.toLowerCase() + '/')}) === 0 ? document.getElementById('video-page') : null;
        var bountyEl = path.toLowerCase().indexOf(bountiesBase + '/') === 0 ? document.getElementById('bounty-page') : null;
        var isPermafleet = path.toLowerCase() === permafleetPath.toLowerCase();
        var isSchedule = path.toLowerCase() === schedulePath.toLowerCase();
        var isSquadrons = path.toLowerCase() === squadronsPath.toLowerCase();
        var isOperate = path.toLowerCase() === ${JSON.stringify(operatePath.toLowerCase())};
        var isOnboarding = path.toLowerCase() === ${JSON.stringify(onboardingPath.toLowerCase())};
        var isVotes = path.toLowerCase() === ${JSON.stringify(votesPath.toLowerCase())};
        var voteEl = path.toLowerCase().indexOf(${JSON.stringify(votesPath.toLowerCase() + '/')}) === 0
          ? document.getElementById('pf-vote-page')
          : null;
        var isFederations = path.toLowerCase() === ${JSON.stringify(federationsPath.toLowerCase())};
        var federationEl = path.toLowerCase().indexOf(${JSON.stringify(federationsPath.toLowerCase() + '/')}) === 0
          ? document.getElementById('federation-page')
          : null;
        var squadronEl = null;
        document.querySelectorAll('.pf-squadron-page').forEach(function (el) {
          if (el.getAttribute('data-path').toLowerCase() === path.toLowerCase()) squadronEl = el;
        });
        var home = document.getElementById('home-page');
        var login = document.getElementById('login-page');
        var eventsEl = document.getElementById('events-page');
        var operationsEl = document.getElementById('operations-page');
        var permafleetEl = document.getElementById('operation-permafleet');
        var scheduleEl = document.getElementById('permafleet-schedule');

        if (home) {
          home.style.display = (!isLogin && !isDiscord && !isRsiClaim && !isWaiting && !isMembers && !isMember && !isAdmin && !isCampaigns && !isEvents && !isOperations && !isIdleRPG && !idlerpgPlayerEl && !isOrganizations && !orgEl && !isRedArmy && !isResources && !isGoonCitizen && !isPassport && !isLeaderboard && !toolEl && !isDrills && !drillEl && !qualEl && !isTournaments && !tournamentEl && !isLeagues && !leagueEl && !isClips && !isClipTimeline && !clipProjectEl && !marketEl && !isBounties && !bountyEl && !isShips && !isVideos && !videoEl && !isPermafleet && !isSchedule && !isSquadrons && !squadronEl && !isOperate && !isOnboarding && !isVotes && !voteEl && !isFederations && !federationEl) ? 'block' : 'none';
        }
        if (login) login.style.display = isLogin ? 'block' : 'none';
        var rsiClaimEl = document.getElementById('rsi-page');
        if (rsiClaimEl) rsiClaimEl.style.display = isRsiClaim ? 'block' : 'none';
        var waitingEl = document.getElementById('waiting-page');
        if (waitingEl) waitingEl.style.display = isWaiting ? 'block' : 'none';
        var membersEl = document.getElementById('members-page');
        if (membersEl) membersEl.style.display = isMembers ? 'block' : 'none';
        var memberEl = document.getElementById('member-page');
        if (memberEl) memberEl.style.display = isMember ? 'block' : 'none';
        var adminEl = document.getElementById('admin-page');
        if (adminEl) adminEl.style.display = isAdmin ? 'block' : 'none';
        var campaignsEl = document.getElementById('campaigns-page');
        if (campaignsEl) campaignsEl.style.display = isCampaigns ? 'block' : 'none';
        if (eventsEl) eventsEl.style.display = isEvents ? 'block' : 'none';
        if (operationsEl) operationsEl.style.display = isOperations ? 'block' : 'none';
        var idlerpgEl = document.getElementById('idlerpg-page');
        if (idlerpgEl) idlerpgEl.style.display = isIdleRPG ? 'block' : 'none';
        var idlerpgPlayerPageEl = document.getElementById('idlerpg-player-page');
        if (idlerpgPlayerPageEl) idlerpgPlayerPageEl.style.display = idlerpgPlayerEl ? 'block' : 'none';
        var organizationsEl = document.getElementById('organizations-page');
        if (organizationsEl) organizationsEl.style.display = isOrganizations ? 'block' : 'none';
        var redArmyEl = document.getElementById('red-army-page');
        if (redArmyEl) redArmyEl.style.display = isRedArmy ? 'block' : 'none';
        document.querySelectorAll('.organization-page').forEach(function (el) {
          el.style.display = el === orgEl ? 'block' : 'none';
        });
        var resourcesEl = document.getElementById('resources-page');
        var gooncitizenEl = document.getElementById('gooncitizen-page');
        if (resourcesEl) resourcesEl.style.display = isResources ? 'block' : 'none';
        if (gooncitizenEl) gooncitizenEl.style.display = isGoonCitizen ? 'block' : 'none';
        var passportEl = document.getElementById('passport-page');
        if (passportEl) passportEl.style.display = isPassport ? 'block' : 'none';
        var leaderboardEl = document.getElementById('leaderboard-page');
        if (leaderboardEl) leaderboardEl.style.display = isLeaderboard ? 'block' : 'none';
        document.querySelectorAll('.tool-page').forEach(function (el) {
          el.style.display = el === toolEl ? 'block' : 'none';
        });
        if (toolEl && !toolEl.getAttribute('data-script-loaded')) {
          var toolScript = toolEl.getAttribute('data-script');
          if (toolScript) {
            toolEl.setAttribute('data-script-loaded', '1');
            var toolTag = document.createElement('script');
            toolTag.src = toolScript;
            document.body.appendChild(toolTag);
          }
        }
        document.querySelectorAll('.qual-page').forEach(function (el) {
          el.style.display = el === qualEl ? 'block' : 'none';
        });
        var drillsEl = document.getElementById('drills-page');
        if (drillsEl) drillsEl.style.display = isDrills ? 'block' : 'none';
        document.querySelectorAll('.drill-page').forEach(function (el) {
          el.style.display = el === drillEl ? 'block' : 'none';
        });
        var tournamentsEl = document.getElementById('tournaments-page');
        if (tournamentsEl) tournamentsEl.style.display = isTournaments ? 'block' : 'none';
        var tournamentPageEl = document.getElementById('tournament-page');
        if (tournamentPageEl) tournamentPageEl.style.display = tournamentEl ? 'block' : 'none';
        var leaguesEl = document.getElementById('leagues-page');
        if (leaguesEl) leaguesEl.style.display = isLeagues ? 'block' : 'none';
        var leaguePageEl = document.getElementById('league-page');
        if (leaguePageEl) leaguePageEl.style.display = leagueEl ? 'block' : 'none';
        var clipsEl = document.getElementById('clips-page');
        if (clipsEl) clipsEl.style.display = isClips ? 'block' : 'none';
        var clipTimelineEl = document.getElementById('clip-timeline-page');
        if (clipTimelineEl) clipTimelineEl.style.display = isClipTimeline ? 'block' : 'none';
        var clipProjectPageEl = document.getElementById('clip-project-page');
        if (clipProjectPageEl) clipProjectPageEl.style.display = clipProjectEl ? 'block' : 'none';
        document.querySelectorAll('.market-page').forEach(function (el) {
          el.style.display = el === marketEl ? 'block' : 'none';
        });
        var discordEl = document.getElementById('discord-page');
        if (discordEl) discordEl.style.display = isDiscord ? 'block' : 'none';
        var bountiesEl = document.getElementById('bounties-page');
        if (bountiesEl) bountiesEl.style.display = isBounties ? 'block' : 'none';
        var bountyPageEl = document.getElementById('bounty-page');
        if (bountyPageEl) bountyPageEl.style.display = bountyEl ? 'block' : 'none';
        var shipsEl = document.getElementById('ships-page');
        if (shipsEl) shipsEl.style.display = isShips ? 'block' : 'none';
        var videosEl = document.getElementById('videos-page');
        if (videosEl) videosEl.style.display = isVideos ? 'block' : 'none';
        var videoPageEl = document.getElementById('video-page');
        if (videoPageEl) videoPageEl.style.display = videoEl ? 'block' : 'none';
        if (permafleetEl) permafleetEl.style.display = isPermafleet ? 'block' : 'none';
        document.body.classList.toggle('op-active', isPermafleet);
        if (scheduleEl) scheduleEl.style.display = isSchedule ? 'block' : 'none';
        document.body.classList.toggle('schedule-active', isSchedule);
        var squadronsEl = document.getElementById('squadrons-page');
        if (squadronsEl) squadronsEl.style.display = isSquadrons ? 'block' : 'none';
        document.querySelectorAll('.pf-squadron-page').forEach(function (el) {
          el.style.display = el === squadronEl ? 'block' : 'none';
        });
        var operateEl = document.getElementById('operate-page');
        if (operateEl) operateEl.style.display = isOperate ? 'block' : 'none';
        var onboardingEl = document.getElementById('onboarding-page');
        if (onboardingEl) onboardingEl.style.display = isOnboarding ? 'block' : 'none';
        var votesEl = document.getElementById('pf-votes-page');
        if (votesEl) votesEl.style.display = isVotes ? 'block' : 'none';
        var votePageEl = document.getElementById('pf-vote-page');
        if (votePageEl) votePageEl.style.display = voteEl ? 'block' : 'none';
        var federationsEl = document.getElementById('federations-page');
        if (federationsEl) federationsEl.style.display = isFederations ? 'block' : 'none';
        var federationPageEl = document.getElementById('federation-page');
        if (federationPageEl) federationPageEl.style.display = federationEl ? 'block' : 'none';
        document.body.classList.toggle('pf-section', isPermafleet || isSchedule || isSquadrons || !!squadronEl || isOperate || isOnboarding || isVotes || !!voteEl || isFederations || !!federationEl || isOrganizations || !!orgEl);

        if (isLogin) document.title = ${loginTitleJson};
        else if (isRsiClaim) document.title = ${JSON.stringify(this._site('rsiClaimDocumentTitle'))};
        else if (isWaiting) document.title = ${JSON.stringify(this._site('waitingDocumentTitle'))};
        else if (isMembers) document.title = ${JSON.stringify(this._site('membersDocumentTitle'))};
        else if (isMember) document.title = 'Member profile — ' + ${titleJson};
        else if (isAdmin) document.title = ${JSON.stringify(this._site('adminDocumentTitle'))};
        else if (isCampaigns) document.title = ${JSON.stringify(this._site('campaignsDocumentTitle'))};
        else if (isEvents) document.title = ${eventsTitleJson};
        else if (isOperations) document.title = ${operationsTitleJson};
        else if (isIdleRPG || idlerpgPlayerEl) document.title = ${idlerpgTitleJson};
        else if (isOrganizations) document.title = ${organizationsTitleJson};
        else if (isRedArmy) document.title = ${redArmyTitleJson};
        else if (isResources) document.title = ${resourcesTitleJson};
        else if (isGoonCitizen) document.title = ${gooncitizenTitleJson};
        else if (isPassport) document.title = ${passportTitleJson};
        else if (isLeaderboard) document.title = ${leaderboardTitleJson};
        else if (toolEl) document.title = toolEl.getAttribute('data-title');
        else if (qualEl) document.title = qualEl.getAttribute('data-title');
        else if (isDrills) document.title = ${drillsTitleJson};
        else if (drillEl) document.title = drillEl.getAttribute('data-title');
        else if (isTournaments) document.title = ${tournamentsTitleJson};
        else if (tournamentEl) document.title = ${tournamentsTitleJson};
        else if (isLeagues || leagueEl) document.title = ${leaguesTitleJson};
        else if (isClipTimeline) document.title = ${JSON.stringify(this._site('clipsTimelineDocumentTitle'))};
        else if (isClips || clipProjectEl) document.title = ${clipsTitleJson};
        else if (marketEl) document.title = ${marketTitleJson};
        else if (isDiscord) document.title = ${JSON.stringify(this._site('discordDocumentTitle'))};
        else if (isBounties || bountyEl) document.title = ${JSON.stringify(this._site('bountiesDocumentTitle'))};
        else if (isShips) document.title = ${JSON.stringify(this._site('shipsDocumentTitle'))};
        else if (isVideos || videoEl) document.title = ${JSON.stringify(this._site('videosDocumentTitle'))};
        else if (orgEl) document.title = (orgEl.querySelector('h1') || {}).textContent + ' — GOON SQUAD';
        else if (isPermafleet) document.title = ${permafleetTitleJson};
        else if (isSchedule) document.title = ${scheduleTitleJson};
        else if (isSquadrons) document.title = ${squadronsTitleJson};
        else if (squadronEl) document.title = squadronEl.getAttribute('data-title');
        else if (isOperate) document.title = ${operateTitleJson};
        else if (isOnboarding) document.title = ${onboardingTitleJson};
        else if (isVotes || voteEl) document.title = ${votesTitleJson};
        else if (isFederations || federationEl) document.title = ${federationsTitleJson};
        else document.title = ${titleJson};
      })();
    </script>
    ${SiteHeader.script()}
    ${PermafleetHeader.script()}
    ${loginScript}
    ${RsiClaimPage.script()}
    ${WaitingPage.script()}
    ${MembersPage.script()}
    ${AdminPage.script()}
    ${CampaignsPage.script()}
    ${HomePage.script({ guildId: widgetId })}
    ${eventsScript}
    ${operationsScript}
    ${idlerpgScript}
    ${idlerpgPlayerScript}
    ${Resources.gooncitizenScript()}
    ${Resources.downloadCheckScript('passport-page')}
    ${Resources.presenceScript()}
    ${DuelLeaderboard.script({ endpoint: this._site('leaderboardEndpoint') })}
    ${drillsScript}
    ${qualificationsScript}
    ${tournamentsScript}
    ${leaguesScript}
    ${clipsScript}
    ${MarketPage.script()}
    ${BountiesPage.script()}
    ${ShipsPage.script()}
    ${VideosPage.script()}
    ${DiscordPage.script()}
    ${permafleetScript}
    ${PermafleetVotes.script()}
    ${Federations.script()}
    ${Organizations.script()}
    ${RedArmyPage.script()}
    ${applicationScript}
  </body>
</html>
`;
  }
}

module.exports = GoonSPA;
