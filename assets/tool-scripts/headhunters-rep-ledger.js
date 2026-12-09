'use strict';

// Headhunters Rep Ledger, built by Kersa for the Squad. Mission data:
// Star Citizen Wiki API, Headhunters missions (4.10.1-LIVE).
(function () {
const root = document.getElementById('tool-headhunters-rep-ledger');
if (!root) return;
const RANKS=[["Neutral",0],["Jr. Contractor",800],["Contractor",2200],["Sr. Contractor",5800],["Veteran Contractor",15000],["Head Contractor",38000],["Elite Contractor",95250]];
const SR=5800;

// r=rank required, rep, t=timer min, d=difficulty, ty=type, sys, reg, tab V/U, f=you fight, s=ship, sub=note
const M=[
// ── Neutral
{r:0,n:"Out of Resources – Small Resupply (intro)",sub:"Refined Tin + Pressurized Ice. Only offered while Neutral; 400 afterwards.",rep:2400,t:60,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"—",tab:"V",f:"Nothing",s:"MOLE + refinery stop"},
{r:0,n:"Out of Detatrine – Small Resupply (intro)",sub:"Detatrine bought cheap at depots. Neutral only; 400 afterwards.",rep:2400,t:30,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"—",tab:"V",f:"Nothing",s:"Any hauler (A2 works)"},
{r:0,n:"Out of Salvage – Small Resupply (intro)",sub:"RMC + Construction Materials. Neutral only; 400 afterwards.",rep:2400,t:60,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"—",tab:"V",f:"Nothing",s:"Vulture, or buy the RMC"},
{r:0,n:"Out of Resources – Small Resupply (Stanton)",sub:"Refined Copper + Corundum to Pyro Gateway. Daymar / Aberdeen, refine at ARC-L1 or CRU-L1.",rep:400,t:60,d:"Trivial",ty:"Haul",sys:"Stanton",reg:"All",tab:"V",f:"Nothing",s:"MOLE + refinery"},
{r:0,n:"Stock Taking",sub:"A-to-B, unprocessed SLAM.",rep:200,t:25,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"—",tab:"U",f:"Nothing",s:"Any cargo ship"},
{r:0,n:"Cargo Retrieval",sub:"Medical supplies, A-to-B.",rep:200,t:25,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"—",tab:"U",f:"Nothing",s:"Any cargo ship"},
{r:0,n:"Getting Our Goods Back",sub:"Hydrogen, two pickups to one drop.",rep:200,t:35,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"—",tab:"U",f:"Nothing",s:"Any cargo ship"},
{r:0,n:"Ground The Upstarts",sub:"Bombing run, very easy.",rep:100,t:6,d:"Easy",ty:"Bomb",sys:"Stanton",reg:"All",tab:"U",f:"2 light ships + ground targets",s:"Any fighter; A2 bombs it"},
{r:0,n:"Surprise Party",sub:"Ambush, very easy. Ship graveyards variant in Stanton.",rep:100,t:7,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"3–6 Aurora / Mustang / Cutter class",s:"Light fighter"},
{r:0,n:"Setting a Trap",sub:"Intro ambush, once only.",rep:100,t:7,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"3–6 light ships",s:"Light fighter"},
{r:0,n:"Headhunter Pilot Needs a Hand",sub:"Defend a Headhunter ship at a Lagrange point.",rep:100,t:10,d:"Easy",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"3 light ships",s:"Light fighter"},
{r:0,n:"Help Headhunters Prospect",sub:"Defend ship, very easy.",rep:100,t:10,d:"Easy",ty:"Ship",sys:"Stanton / Nyx",reg:"All",tab:"U",f:"2 ships",s:"Light fighter"},
{r:0,n:"See What's Out There",sub:"Patrol, very easy.",rep:100,t:15,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5 ships over the route",s:"Light fighter"},
{r:0,n:"Kill the king",sub:"Derelict outpost boss.",rep:100,t:16,d:"Easy",ty:"FPS",sys:"Pyro",reg:"CD",tab:"V",f:"5 NPCs on foot",s:"FPS kit; any ship to land"},
{r:0,n:"Wanna be a Headhunter?",sub:"VLRT bounty, 45 s cooldown, re-accept after abandon.",rep:50,t:10,d:"Easy",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"Aurora / Pisces / Hull A target + 1–3 light escorts",s:"Aurora or Mustang is enough"},
{r:0,n:"Target takedown for a fast track in",sub:"VE ship bounty at an asteroid base.",rep:50,t:10,d:"Easy",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"2–4 light ships",s:"Light fighter"},
{r:0,n:"Deep space hit",sub:"Asteroid base, on foot. Region D at Jr. Contractor.",rep:50,t:8,d:"Easy",ty:"FPS",sys:"Pyro",reg:"ABC",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:0,n:"Need someone taken out",sub:"Derelict outposts / caves.",rep:50,t:9,d:"Easy",ty:"FPS",sys:"Pyro",reg:"A",tab:"V",f:"4 NPCs",s:"FPS kit"},
{r:0,n:"A Swift Reprisal",sub:"Cave clear.",rep:50,t:12,d:"Easy",ty:"FPS",sys:"Pyro",reg:"A",tab:"V",f:"4 NPCs",s:"FPS kit"},
{r:0,n:"Grab 'n' go",sub:"Recover cargo, very easy.",rep:50,t:7,d:"Easy",ty:"Ship+Cargo",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"3 ships, then tractor the boxes",s:"Cutlass-class (guns + hold)"},
{r:0,n:"Track Down / Anybody Seen [Target] (empty cave)",sub:"Missing person in an unoccupied or fauna cave. 25 in Region A.",rep:50,t:10,d:"Trivial",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"Kopions at most",s:"FPS kit"},
{r:0,n:"Reputation Management (derelict outpost)",sub:"",rep:25,t:15,d:"Easy",ty:"FPS",sys:"Pyro",reg:"CD",tab:"V",f:"4 NPCs",s:"FPS kit"},
{r:0,n:"Shut Off Power at [Location]",sub:"Asteroid-base sabotage.",rep:25,t:10,d:"Easy",ty:"Sabotage",sys:"Pyro",reg:"ABCD",tab:"U",f:"Base guards",s:"FPS kit"},
{r:0,n:"Scrap Salvage at [Location]",sub:"Hand-salvage at a Headhunter outpost.",rep:25,t:5,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"ABCD",tab:"U",f:"Nothing",s:"Hand salvage tool"},
{r:0,n:"Get Our Shit!",sub:"LRT retrieve cargo. Poor rep for the fight.",rep:25,t:10,d:"Medium",ty:"Ship+Cargo",sys:"Pyro",reg:"ABCD",tab:"U",f:"7 ships",s:"Medium fighter + hold"},
// ── Jr. Contractor
{r:1,n:"Out of Resources / Salvage / Detatrine – Small Resupply (repeat)",sub:"Same deliveries as the intros.",rep:400,t:45,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"—",tab:"V",f:"Nothing",s:"MOLE / hauler / Vulture"},
{r:1,n:"Little Heavy Lifting – 3 boxes",sub:"Local courier at Ashland, The Golden Riviera, Pyro IV tradepost.",rep:200,t:18,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"BC",tab:"U",f:"Nothing",s:"Anything"},
{r:1,n:"Hauling ask.",sub:"Cross-region haul, once only.",rep:200,t:20,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"C",tab:"U",f:"Nothing",s:"Any cargo ship"},
{r:1,n:"Headhunter Pilot in Trouble",sub:"Defend ship; asteroid-base and Lagrange variants.",rep:150,t:13,d:"Easy",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"2 × Mirai Razor LX",s:"Light fighter"},
{r:1,n:"Track Down [Target] (occupied cave)",sub:"Rustville (A), Golden Riviera (B), Last Landings (D) variants.",rep:200,t:18,d:"Easy",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"Cave NPCs",s:"FPS kit"},
{r:1,n:"[Location] has been greenlit",sub:"CFP outpost clear.",rep:150,t:16,d:"Easy",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:1,n:"Return Goods / Search for Ship",sub:"MRT retrieve cargo at a crim base or Lagrange point.",rep:150,t:13,d:"Medium",ty:"Ship+Cargo",sys:"Pyro",reg:"ABCD",tab:"U",f:"7 ships",s:"Medium fighter + hold"},
{r:1,n:"Gone But Not Forgotten",sub:"Cross-region cargo recovery.",rep:150,t:30,d:"Easy",ty:"Ship+Cargo",sys:"Pyro",reg:"ABCD",tab:"U",f:"3 ships",s:"Cutlass-class"},
{r:1,n:"Take Out CFP Fuel Supply (Region C)",sub:"Bombing run on a CFP outpost.",rep:100,t:5,d:"Easy",ty:"Bomb",sys:"Pyro",reg:"C",tab:"U",f:"Outpost defences, no ship spawns",s:"A2 or any fighter"},
{r:1,n:"Cut CFP Power",sub:"",rep:75,t:5,d:"Easy",ty:"Sabotage",sys:"Pyro",reg:"C",tab:"U",f:"Outpost guards",s:"FPS kit"},
{r:1,n:"Clear CFP Servers",sub:"Break all but one server, stack up to three.",rep:75,t:10,d:"Easy",ty:"Sabotage",sys:"Pyro",reg:"B",tab:"U",f:"Outpost guards",s:"FPS kit"},
{r:1,n:"Wipe CFP Data Farm",sub:"75 rep / 10 min in Region C; 200 rep / 22 min in Region A.",rep:75,t:10,d:"Easy",ty:"Sabotage",sys:"Pyro",reg:"AC",tab:"U",f:"Outpost guards",s:"FPS kit"},
{r:1,n:"Wipe CFP Data Farm (Region A)",sub:"Multi-outpost version.",rep:200,t:22,d:"Easy",ty:"Sabotage",sys:"Pyro",reg:"A",tab:"U",f:"Outpost guards",s:"FPS kit"},
{r:1,n:"Shutdown CFP's Comms",sub:"Disable comm towers.",rep:75,t:12,d:"Easy",ty:"Sabotage",sys:"Pyro",reg:"—",tab:"U",f:"Tower guards",s:"FPS kit"},
{r:1,n:"Silent Strike",sub:"Ambush, easy.",rep:100,t:9,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"6–8 light ships",s:"Light fighter"},
{r:1,n:"No Fly Zone",sub:"Bombing run, easy.",rep:100,t:8,d:"Easy",ty:"Bomb",sys:"Stanton",reg:"All",tab:"U",f:"2 ships",s:"Fighter or A2"},
{r:1,n:"Keep Fuel Tanks Safe From Upstarts",sub:"Defend tanks, very easy.",rep:100,t:10,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"4 ships",s:"Light fighter"},
{r:1,n:"Protect Fuel Tanks From Luggers",sub:"Defend tanks, easy.",rep:100,t:12,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–6 ships",s:"Light fighter"},
{r:1,n:"Headhunter Needs Help",sub:"Defend ship, easy.",rep:100,t:15,d:"Easy",ty:"Ship",sys:"Stanton / Nyx",reg:"All",tab:"U",f:"2–3 ships",s:"Light fighter"},
{r:1,n:"Taking what's ours",sub:"Recover cargo, easy.",rep:100,t:10,d:"Easy",ty:"Ship+Cargo",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"4 ships",s:"Cutlass-class"},
{r:1,n:"Scout and Scan",sub:"Patrol, easy.",rep:100,t:18,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5 ships",s:"Light fighter"},
{r:1,n:"Eliminate Annoyance",sub:"Escort, very easy tier but 7 spawns.",rep:100,t:11,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"7 ships",s:"Medium fighter"},
{r:1,n:"Plug a traitor / Looking for a little revenge",sub:"CFP outpost, on foot.",rep:100,t:16,d:"Easy",ty:"FPS",sys:"Pyro",reg:"C",tab:"V",f:"4 NPCs",s:"FPS kit"},
{r:1,n:"Green light on Remote Outpost",sub:"",rep:100,t:15,d:"Easy",ty:"FPS",sys:"Pyro",reg:"D",tab:"V",f:"4 NPCs",s:"FPS kit"},
{r:1,n:"Need a CFP taken down",sub:"100 / 22 min in A; 75 / 40 min in B; C and D at Contractor.",rep:100,t:22,d:"Easy",ty:"FPS",sys:"Pyro",reg:"AB",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:1,n:"Teach CFP A Lesson",sub:"Multi-outpost bombing run.",rep:100,t:12,d:"Easy",ty:"Bomb",sys:"Pyro",reg:"B",tab:"U",f:"Outpost defences",s:"A2 or fighter"},
{r:1,n:"Simple Hit",sub:"LRT ship bounty.",rep:75,t:14,d:"Easy",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"3–4 light ships",s:"Light fighter"},
{r:1,n:"[TargetName] needs stomping / Target at [Location]",sub:"VLRT / VE ship bounties.",rep:50,t:12,d:"Easy",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"2–4 light ships",s:"Light fighter"},
{r:1,n:"Need a hitter / Hitting a CFP site / Shot in the chaos",sub:"Asteroid base or CFP outpost, on foot.",rep:50,t:12,d:"Easy",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"4–5 NPCs",s:"FPS kit"},
{r:1,n:"Track Down [Target] (crim base)",sub:"",rep:50,t:12,d:"Easy",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"Base NPCs",s:"FPS kit"},
// ── Contractor
{r:2,n:"Take Out CFP Fuel Supply (Regions A / B)",sub:"Bombing run on a CFP outpost. Best rep per minute in the tier.",rep:200,t:5,d:"Easy",ty:"Bomb",sys:"Pyro",reg:"AB",tab:"U",f:"Outpost defences, no ship spawns",s:"A2 or any fighter"},
{r:2,n:"Little Heavy Lifting – 4 boxes",sub:"Ashland, The Golden Riviera, Pyro IV tradepost.",rep:400,t:22,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"BC",tab:"U",f:"Nothing",s:"Anything"},
{r:2,n:"Ambush Op",sub:"Ambush, medium. A friendly Merlin helps.",rep:150,t:10,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"1–3 light ships + 1 RAFT / Cutlass / Freelancer target",s:"Light fighter"},
{r:2,n:"Find [Target|Last] (crim base)",sub:"",rep:200,t:18,d:"Easy",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"Base NPCs",s:"FPS kit"},
{r:2,n:"Track Down [Target] (occupied derelict)",sub:"",rep:200,t:18,d:"Easy",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"Derelict NPCs",s:"FPS kit"},
{r:2,n:"Back up needed at outpost",sub:"Headhunter outpost.",rep:200,t:25,d:"Easy",ty:"FPS",sys:"Pyro",reg:"CD",tab:"V",f:"4 NPCs",s:"FPS kit"},
{r:2,n:"Turf War",sub:"Shadowfall.",rep:200,t:20,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:2,n:"Death and cargo",sub:"Asteroid base clear + retrieve stolen goods.",rep:150,t:16,d:"Easy",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"4 NPCs",s:"FPS kit + a hold"},
{r:2,n:"Block XenoThreat Expansion",sub:"The Golden Riviera.",rep:200,t:40,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"7 XT NPCs",s:"FPS kit, heavy armour"},
{r:2,n:"Need a CFP taken down (C / D)",sub:"",rep:100,t:22,d:"Easy",ty:"FPS",sys:"Pyro",reg:"CD",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:2,n:"Blow Up XenoThreat Fuel Reserves",sub:"XT outpost bombing run.",rep:100,t:15,d:"Easy",ty:"Bomb",sys:"Pyro",reg:"D",tab:"U",f:"Outpost defences",s:"A2 or fighter"},
{r:2,n:"Stopping the Competition",sub:"Bombing run, medium.",rep:150,t:10,d:"Easy",ty:"Bomb",sys:"Stanton",reg:"All",tab:"U",f:"2 ships",s:"Fighter or A2"},
{r:2,n:"Space Patrol",sub:"Patrol, medium.",rep:150,t:20,d:"Easy",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–6 ships",s:"Light fighter"},
{r:2,n:"Backup Needed Now",sub:"Defend ship, medium.",rep:150,t:18,d:"Medium",ty:"Ship",sys:"Stanton / Nyx",reg:"All",tab:"U",f:"2–4 ships",s:"Medium fighter"},
{r:2,n:"Finish the job",sub:"Recover cargo, medium.",rep:150,t:17,d:"Medium",ty:"Ship+Cargo",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5 ships",s:"Cutlass / Freelancer"},
{r:2,n:"Headhunter Ship Needs Backup",sub:"MRT defend ship at a crim base. Heavy spawn list for its rank.",rep:200,t:18,d:"Hard",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"1–3 at once from F8A, Scorpius, Vanguard, Ares, Corsair, Redeemer",s:"F7A Mk II / Gladius, experienced"},
{r:2,n:"Secure Fuel Tanks From Rivals",sub:"Defend tanks, medium.",rep:150,t:30,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–8 ships",s:"Medium fighter"},
{r:2,n:"Stop Gang From Destroying Fuel Tanks",sub:"Defend tanks, hard.",rep:200,t:48,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–9 ships",s:"Medium fighter"},
{r:2,n:"Keep [Location] Safe / Provide Protection",sub:"Escort + defend, 9–13 spawns.",rep:100,t:25,d:"Group",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"9–13 ships",s:"Wing"},
// ── Sr. Contractor
{r:3,n:"Little Heavy Lifting – 5 boxes",sub:"Ashland, The Golden Riviera, Pyro IV tradepost. Zero combat.",rep:800,t:30,d:"Trivial",ty:"Haul",sys:"Pyro",reg:"BC",tab:"U",f:"Nothing",s:"Anything"},
{r:3,n:"Treat yourself to a fight",sub:"MRT ship bounty.",rep:300,t:18,d:"Medium",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"Gladius / Sabre / Vanguard / Taurus / 600i-class target + 1–2 escorts",s:"Medium fighter (F7C Mk II, Gladius, Sabre)"},
{r:3,n:"Hit a CFP Ship",sub:"MRT ship bounty on CFP.",rep:300,t:20,d:"Medium",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"Target + 1–2 escorts",s:"Medium fighter"},
{r:3,n:"Track Down [Target] (XT base chain)",sub:"",rep:400,t:22,d:"Medium",ty:"FPS",sys:"Pyro",reg:"ACD",tab:"V",f:"XT base NPCs",s:"FPS kit, heavy armour"},
{r:3,n:"Hit XenoThreat at Remote Outpost",sub:"",rep:300,t:20,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"5 XT NPCs",s:"FPS kit, heavy armour"},
{r:3,n:"A little retaliation",sub:"CFP cluster clear.",rep:300,t:30,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:3,n:"Reputation Management (XT outpost)",sub:"",rep:300,t:30,d:"Medium",ty:"FPS",sys:"Pyro",reg:"D",tab:"V",f:"4 XT NPCs",s:"FPS kit, heavy armour"},
{r:3,n:"XenoThreat Lieutenant needs some killing",sub:"Fast but low rep.",rep:75,t:5,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"4 XT NPCs",s:"FPS kit"},
{r:3,n:"Taking out some XenoThreat trash",sub:"",rep:150,t:16,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"5 XT NPCs",s:"FPS kit"},
{r:3,n:"Wasting Their Stockpile",sub:"Bombing run, hard.",rep:200,t:12,d:"Easy",ty:"Bomb",sys:"Stanton",reg:"All",tab:"U",f:"2 ships",s:"Fighter or A2"},
{r:3,n:"Blow Up CFP Fuel Reserves",sub:"CFP outpost bombing run.",rep:200,t:22,d:"Easy",ty:"Bomb",sys:"Pyro",reg:"B",tab:"U",f:"Outpost defences",s:"A2 or fighter"},
{r:3,n:"Knock Power Out",sub:"Multi-sabotage at asteroid bases.",rep:200,t:22,d:"Easy",ty:"Sabotage",sys:"Pyro",reg:"ABCD",tab:"U",f:"Base guards",s:"FPS kit"},
{r:3,n:"Reprisal Attack",sub:"Ambush, hard.",rep:200,t:16,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"3–7 ships",s:"Medium fighter"},
{r:3,n:"Convince Upstarts to Abandon Sector",sub:"Bombing run + kill ships at asteroid bases.",rep:200,t:22,d:"Medium",ty:"Ship",sys:"Pyro",reg:"ABD",tab:"U",f:"5 ships + structures",s:"Medium fighter"},
{r:3,n:"Bring Down the Hammer",sub:"Defend ship, hard.",rep:200,t:22,d:"Medium",ty:"Ship",sys:"Stanton / Nyx",reg:"All",tab:"U",f:"3–4 ships",s:"Medium fighter"},
{r:3,n:"Looking For Trouble",sub:"Patrol, hard.",rep:200,t:27,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–8 ships",s:"Medium fighter"},
{r:3,n:"Jackpot",sub:"Recover cargo, hard.",rep:200,t:25,d:"Hard",ty:"Ship+Cargo",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"8 ships",s:"Heavy fighter + hold"},
{r:3,n:"Guard Fuel Tanks / Stop Attack / Restore Order / Secure [Location]",sub:"Long escort and defend chains.",rep:250,t:90,d:"Group",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–21 ships over 60–126 min",s:"Wing"},
// ── Veteran
{r:4,n:"Wanted: [TargetName] (HRT)",sub:"10-min timer in Regions C / D, 25 min in A / B.",rep:600,t:25,d:"Hard",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"Carrack / M2 / Perseus / Starfarer-class target + 2–3 fighters",s:"Vanguard Warden, F8A, Ares Ion"},
{r:4,n:"Kill Order (HRT, CFP)",sub:"Bug history with missing markers.",rep:600,t:25,d:"Hard",ty:"Ship",sys:"Pyro",reg:"AD",tab:"U",f:"Heavy target + 2–3 fighters",s:"Heavy fighter"},
{r:4,n:"Wanted: [TargetName] (Shadowfall, on foot)",sub:"",rep:600,t:30,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"6 NPCs",s:"FPS kit"},
{r:4,n:"Should'a left it to a professional",sub:"Region A variant is Unverified.",rep:600,t:35,d:"Medium",ty:"FPS",sys:"Pyro",reg:"BD",tab:"V",f:"4 XT NPCs",s:"FPS kit, heavy armour"},
{r:4,n:"Find HH Crewmember & Finish the Job (hard)",sub:"400 in B, 600 in A / D. Destroy an item.",rep:600,t:25,d:"Medium",ty:"FPS",sys:"Pyro",reg:"ABD",tab:"V",f:"XT outpost NPCs",s:"FPS kit, heavy armour"},
{r:4,n:"Drop a XenoThreat",sub:"",rep:400,t:30,d:"Medium",ty:"FPS",sys:"Pyro",reg:"D",tab:"V",f:"5 XT NPCs",s:"FPS kit, heavy armour"},
{r:4,n:"Trapping a Rat",sub:"Bombing run, very hard tier, still 2 spawns.",rep:250,t:13,d:"Easy",ty:"Bomb",sys:"Stanton",reg:"All",tab:"U",f:"2 ships",s:"Fighter or A2"},
{r:4,n:"Tactical Strike",sub:"Ambush, very hard.",rep:250,t:19,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"3–7 ships",s:"Medium fighter"},
{r:4,n:"Crash some ships",sub:"Multi-kill at asteroid bases.",rep:300,t:25,d:"Medium",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"5–6 ships",s:"Medium fighter"},
{r:4,n:"Stand Our Ground",sub:"Patrol, very hard.",rep:250,t:30,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–9 ships",s:"Medium fighter"},
{r:4,n:"Driving CFP out",sub:"",rep:150,t:16,d:"Medium",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"6 NPCs",s:"FPS kit"},
{r:4,n:"Sweep and clear CFP haunts / Taking XT Turf",sub:"Two-cluster chains.",rep:300,t:35,d:"Hard",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"6–7 NPCs",s:"FPS kit, heavy armour"},
{r:4,n:"Getting what we deserve",sub:"Recover cargo, very hard.",rep:200,t:33,d:"Hard",ty:"Ship+Cargo",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"9 ships",s:"Heavy fighter + hold"},
{r:4,n:"Get the Good Stuff",sub:"HRT retrieve cargo at a crim base.",rep:1200,t:29,d:"Group",ty:"Ship+Cargo",sys:"Pyro",reg:"ABCD",tab:"U",f:"10 ships",s:"Wing"},
// ── Head
{r:5,n:"Green light on [TargetName|Last]",sub:"Last Ditch.",rep:1200,t:35,d:"Medium",ty:"FPS",sys:"Pyro",reg:"A",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:5,n:"Paid Target in CFP",sub:"Chain hit.",rep:1200,t:35,d:"Medium",ty:"FPS",sys:"Pyro",reg:"C",tab:"V",f:"5 NPCs",s:"FPS kit"},
{r:5,n:"Unfinished Contract",sub:"",rep:800,t:40,d:"Medium",ty:"FPS",sys:"Pyro",reg:"ABD",tab:"V",f:"4 XT NPCs",s:"FPS kit, heavy armour"},
{r:5,n:"Find HH Crewmember & Finish the Job (very hard)",sub:"",rep:800,t:30,d:"Medium",ty:"FPS",sys:"Pyro",reg:"ABD",tab:"V",f:"XT NPCs",s:"FPS kit, heavy armour"},
{r:5,n:"Time to roll on CFP",sub:"Chain clear.",rep:400,t:25,d:"Medium",ty:"FPS",sys:"Pyro",reg:"C",tab:"V",f:"4 NPCs",s:"FPS kit"},
{r:5,n:"Outsmarting our Enemies",sub:"Bombing run, super.",rep:300,t:15,d:"Easy",ty:"Bomb",sys:"Stanton",reg:"All",tab:"U",f:"2 ships",s:"Fighter or A2"},
{r:5,n:"Elite Op",sub:"Ambush, super.",rep:300,t:23,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–7 ships",s:"Medium / heavy fighter"},
{r:5,n:"Hunt Some Heads",sub:"Patrol, super.",rep:300,t:39,d:"Medium",ty:"Ship",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"5–10 ships",s:"Heavy fighter"},
{r:5,n:"Looking for a Damn Hero",sub:"Defend ship, super.",rep:300,t:40,d:"Medium",ty:"Ship",sys:"Stanton / Nyx",reg:"All",tab:"U",f:"2–4 ships",s:"Heavy fighter"},
{r:5,n:"Hit a CFP Complex / Taking down a XT Hideout",sub:"Three-cluster chains.",rep:400,t:45,d:"Hard",ty:"FPS",sys:"Pyro",reg:"B",tab:"V",f:"7–8 NPCs",s:"FPS kit, heavy armour"},
{r:5,n:"Primo Target (VHRT)",sub:"",rep:1200,t:25,d:"Group",ty:"Ship",sys:"Pyro",reg:"ABCD",tab:"U",f:"Very-high-risk target + escorts",s:"Wing"},
{r:5,n:"Two Birds, One Stone",sub:"VHRT retrieve cargo at an XT base.",rep:2400,t:45,d:"Group",ty:"Ship+Cargo",sys:"Pyro",reg:"ABCD",tab:"U",f:"11 ships",s:"Wing"},
{r:5,n:"Worth the trouble",sub:"Recover cargo, super.",rep:300,t:33,d:"Group",ty:"Ship+Cargo",sys:"Pyro / Stanton / Nyx",reg:"All",tab:"U",f:"10 ships",s:"Wing"},
// ── Elite
{r:6,n:"Purge XenoThreat Servers",sub:"Shadowfall.",rep:3200,t:35,d:"Hard",ty:"Sabotage",sys:"Pyro",reg:"B",tab:"U",f:"XT stronghold guards",s:"FPS kit, heavy armour"},
{r:6,n:"Destroy XenoThreat Fuel Reserves",sub:"Shadowfall bombing run.",rep:3200,t:35,d:"Hard",ty:"Bomb",sys:"Pyro",reg:"B",tab:"U",f:"Stronghold defences",s:"A2 / bomber"},
{r:6,n:"Stop Rivals from Launching Heist",sub:"Last Ditch.",rep:3200,t:35,d:"Hard",ty:"Sabotage",sys:"Pyro",reg:"A",tab:"U",f:"Stronghold guards",s:"FPS kit, heavy armour"},
{r:6,n:"Go on the warpath",sub:"XT outpost chain.",rep:400,t:30,d:"Medium",ty:"FPS",sys:"Pyro",reg:"D",tab:"V",f:"5 XT NPCs",s:"FPS kit, heavy armour"},
{r:6,n:"Ghost some XenoTrash (ERT)",sub:"",rep:3200,t:25,d:"Group",ty:"Ship",sys:"Pyro",reg:"BCD",tab:"U",f:"Hammerhead target + 3 Hammerhead / Idris-M",s:"Capital wing"},
{r:6,n:"Hit on XenoThreat command",sub:"Three-base boss chain.",rep:400,t:42,d:"Group",ty:"FPS",sys:"Pyro",reg:"ABCD",tab:"V",f:"9 XT NPCs across 3 bases",s:"Squad"}
];
M.forEach(m=>{m.rpm=m.rep/m.t});

// planner loops: per style, per rank tier (0..3) → {rep, t, label}
const LOOPS={
  "Hauler / miner":{tag:"MOLE · A2",steps:[
    {r:0,rep:2400,t:60,l:"Out of Resources – Small Resupply (intro), 2,400 — or all three intros for 7,200"},
    {r:1,rep:200,t:18,l:"Little Heavy Lifting 3-box (B/C), 200 — or resupply repeats, 400"},
    {r:2,rep:400,t:22,l:"Little Heavy Lifting 4-box (B/C), 400"},
    {r:3,rep:800,t:30,l:"Little Heavy Lifting 5-box (B/C), 800"}]},
  "Fighter":{tag:"Gladius · Arrow · F7C",steps:[
    {r:0,rep:100,t:7,l:"Surprise Party (any system) or Pilot Needs a Hand, 100"},
    {r:1,rep:150,t:13,l:"Pilot in Trouble, 150 — fill gaps with Take Out CFP Fuel (C), 100 / 5 min"},
    {r:2,rep:200,t:5,l:"Take Out CFP Fuel Supply (A/B), 200 / 5 min — Ambush Op as backup"},
    {r:3,rep:300,t:18,l:"Treat yourself to a fight / Hit a CFP Ship, 300"}]},
  "On foot":{tag:"FPS kit",steps:[
    {r:0,rep:100,t:16,l:"Kill the king (C/D), 100 — or Deep space hit, 50 / 8 min"},
    {r:1,rep:200,t:18,l:"Track Down [Target] in an occupied cave, 200"},
    {r:2,rep:200,t:18,l:"Find [Target] / Track Down at an occupied derelict, 200"},
    {r:3,rep:400,t:22,l:"Track Down (XT base chain), 400 — Hit XT at Remote Outpost (B), 300"}]}
};

const $=s=>root.querySelector(s);
const state={r:new Set(["0","1","2","3"]),d:new Set(["Trivial","Easy","Medium","Hard"]),ty:new Set(["Ship","Ship+Cargo","Bomb","FPS","Sabotage","Haul"]),sys:new Set(["Pyro","Stanton","Nyx"]),tab:new Set(["V","U"]),reg:new Set(["A","B","C","D"]),q:"",unl:false,sort:"rpm",dir:-1,rep:0};

function load(){try{const s=JSON.parse(localStorage.getItem("hhledger")||"{}");if(typeof s.rep==="number")state.rep=s.rep;}catch(e){}}
function save(){try{localStorage.setItem("hhledger",JSON.stringify({rep:state.rep}))}catch(e){}}

function rankOf(rep){let i=0;for(let k=0;k<RANKS.length;k++){if(rep>=RANKS[k][1])i=k}return i}
const fmt=n=>n.toLocaleString("en-US");

function renderTrack(){
  const rep=state.rep, ri=rankOf(rep);
  $("#hh-rankName").textContent=RANKS[ri][0];
  const next=RANKS[ri+1];
  $("#hh-toNext").textContent=next?fmt(Math.max(0,next[1]-rep))+" → "+next[0]:"maxed";
  $("#hh-toSr").textContent=rep>=SR?"reached ✓":fmt(SR-rep);
  const MAX=16000; // bar scale to just past Veteran
  const pct=Math.min(100,rep/MAX*100);
  $("#hh-fill").style.width=pct+"%";
  const bar=$("#hh-bar"), ticks=$("#hh-ticks");
  bar.querySelectorAll(".tick").forEach(t=>t.remove()); ticks.innerHTML="";
  RANKS.slice(1,5).forEach(([name,v])=>{
    const x=v/MAX*100;
    const t=document.createElement("div");t.className="tick"+(rep>=v?" hit":"");t.style.left=x+"%";bar.appendChild(t);
    const l=document.createElement("span");l.style.left=x+"%";l.innerHTML=name.replace(" Contractor","")+"<i>"+fmt(v)+"</i>";
    if(v===SR)l.classList.add("goal");ticks.appendChild(l);
  });
}

function renderLoops(){
  const rep=state.rep, ri=rankOf(rep);
  const box=$("#hh-loops");box.innerHTML="";
  Object.entries(LOOPS).forEach(([name,cfg])=>{
    const cur=cfg.steps[Math.min(ri,3)];
    // simulate to SR
    let r=rep,runs=0,mins=0,path=[];
    if(rep<SR){
      for(let k=ri;k<=3;k++){
        const st=cfg.steps[k];const goal=(k<3)?RANKS[k+1][1]:SR;
        if(r>=goal)continue;
        const n=Math.ceil((goal-r)/st.rep);runs+=n;mins+=n*st.t;r+=n*st.rep;
        path.push(n+" × "+st.l.split(",")[0]);
      }
    }
    const el=document.createElement("div");el.className="loop";
    el.innerHTML=`<h3>${name}<small>${cfg.tag}</small></h3>
      <div class="now">Now: <b>${cur.l}</b></div>
      ${rep>=SR?`<div class="est">Sr. Contractor reached. Next loop: <strong>${cfg.steps[3].l.split(",")[0]}</strong></div>`:
      `<div class="est">To 5,800: about <strong>${runs}</strong> runs · <strong>${Math.round(mins/60*10)/10} h</strong> of contract timer</div>
       <ol class="steps">${path.map(p=>"<li>"+p+"</li>").join("")}</ol>`}`;
    box.appendChild(el);
  });
}

function matches(m){
  if(!state.r.has(String(m.r)))return false;
  if(!state.d.has(m.d))return false;
  if(!state.ty.has(m.ty))return false;
  if(![...state.sys].some(s=>m.sys.includes(s)))return false;
  if(!state.tab.has(m.tab))return false;
  if(m.reg!=="All"&&m.reg!=="—"&&![...state.reg].some(x=>m.reg.includes(x)))return false;
  if(state.unl&&m.r>rankOf(state.rep))return false;
  if(state.q){const q=state.q.toLowerCase();const hay=(m.n+" "+m.sub+" "+m.f+" "+m.s+" "+m.sys).toLowerCase();if(!hay.includes(q))return false}
  return true;
}
const REGTXT=r=>r==="All"?"All":r==="—"?"—":r.split("").join(" ");
const TYTXT={Ship:"Ship",'Ship+Cargo':"Ship + cargo",Bomb:"Bombing",FPS:"On foot",Sabotage:"Sabotage",Haul:"Hauling"};

function renderTable(){
  const ri=rankOf(state.rep);
  const rows=M.filter(matches);
  const cmp=(a,b)=>{const k=state.sort;let va=a[k],vb=b[k];if(typeof va==="string"){va=va.toLowerCase();vb=vb.toLowerCase();return va<vb?-state.dir:va>vb?state.dir:0}return (va-vb)*state.dir};
  const tb=$("#hh-rows");tb.innerHTML="";
  let shown=0;
  for(let k=0;k<RANKS.length;k++){
    const g=rows.filter(m=>m.r===k).sort(cmp);
    if(!g.length)continue;
    const best=Math.max(...g.map(m=>m.rpm));
    const gr=document.createElement("tr");gr.className="group";
    gr.innerHTML=`<td colspan="11">${RANKS[k][0]} <span>${fmt(RANKS[k][1])} rep</span> <span class="${k<=ri?"unl":""}">${k<=ri?"unlocked":"locked"}</span></td>`;
    tb.appendChild(gr);
    g.forEach(m=>{
      shown++;
      const tr=document.createElement("tr");
      if(m.r>ri)tr.classList.add("locked");
      if(m.rpm===best&&m.d!=="Group")tr.classList.add("best");
      tr.innerHTML=`<td class="name">${m.n}${m.sub?`<small>${m.sub}</small>`:""}</td>
        <td class="num">${fmt(m.rep)}</td>
        <td class="num">${m.t} min</td>
        <td class="num">${m.rpm>=10?m.rpm.toFixed(0):m.rpm.toFixed(1)}</td>
        <td><span class="pill ${m.d}">${m.d}</span></td>
        <td>${TYTXT[m.ty]}</td>
        <td>${m.sys}</td>
        <td class="reg">${REGTXT(m.reg)}</td>
        <td><span class="tab ${m.tab}">${m.tab==="V"?"Verified":"Unverified"}</span></td>
        <td class="fight">${m.f}</td>
        <td class="ship">${m.s}</td>`;
      tb.appendChild(tr);
    });
  }
  $("#hh-count").textContent=shown+" of "+M.length+" contracts";
  root.querySelectorAll("thead th").forEach(th=>{const a=th.querySelector(".arr");if(a)a.remove();if(th.dataset.s===state.sort){const s=document.createElement("span");s.className="arr";s.textContent=state.dir<0?"▼":"▲";th.appendChild(s)}});
}

function renderAll(){renderTrack();renderLoops();renderTable()}

// events
root.querySelectorAll(".chip").forEach(c=>c.addEventListener("click",()=>{
  const k=c.dataset.k,v=c.dataset.v;
  if(state[k].has(v))state[k].delete(v);else state[k].add(v);
  c.classList.toggle("on");renderTable();
}));
$("#hh-q").addEventListener("input",e=>{state.q=e.target.value.trim();renderTable()});
$("#hh-unlockedOnly").addEventListener("click",e=>{state.unl=!state.unl;e.target.setAttribute("aria-pressed",String(state.unl));e.target.textContent=state.unl?"Showing only what I can take now — show all":"Only what I can take now";renderTable()});
$("#hh-reset").addEventListener("click",()=>{
  state.r=new Set(["0","1","2","3"]);state.d=new Set(["Trivial","Easy","Medium","Hard"]);state.ty=new Set(["Ship","Ship+Cargo","Bomb","FPS","Sabotage","Haul"]);state.sys=new Set(["Pyro","Stanton","Nyx"]);state.tab=new Set(["V","U"]);state.reg=new Set(["A","B","C","D"]);state.q="";state.unl=false;state.sort="rpm";state.dir=-1;
  $("#hh-q").value="";$("#hh-unlockedOnly").textContent="Only what I can take now";$("#hh-unlockedOnly").setAttribute("aria-pressed","false");
  root.querySelectorAll(".chip").forEach(c=>{c.classList.toggle("on",state[c.dataset.k].has(c.dataset.v))});
  renderTable();
});
root.querySelectorAll("thead th[data-s]").forEach(th=>th.addEventListener("click",()=>{
  const s=th.dataset.s;if(state.sort===s)state.dir*=-1;else{state.sort=s;state.dir=(s==="n"||s==="d"||s==="ty"||s==="sys"||s==="reg"||s==="tab")?1:-1}
  renderTable();
}));
$("#hh-rep").addEventListener("input",e=>{const v=parseInt(e.target.value,10);state.rep=isNaN(v)||v<0?0:v;save();renderAll()});

load();$("#hh-rep").value=state.rep;renderAll();
})();
