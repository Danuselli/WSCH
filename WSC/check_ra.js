const i = require("sql.js").default;
const f = require("fs");
(async () => {
  const S = await i();
  const p = process.env.APPDATA + "/wsch/wsc.db";
  const d = new S.Database(f.readFileSync(p));

  // Find Millot
  const m = d.exec("SELECT firstName,lastName,mainPosition1,mainPosition2,sidePosition1,sidePosition2 FROM players WHERE lastName LIKE '%illot%'");
  console.log("Millot:", JSON.stringify(m[0] ? m[0].values : []));

  // Top RA by rating
  const ra = d.exec("SELECT firstName,lastName,ROUND(AVG(rating),1) as r,COUNT(*) as games FROM players p INNER JOIN gameStats gs ON p.id=gs.playerId WHERE p.mainPosition1='RA' OR p.mainPosition2='RA' OR p.sidePosition1='RA' OR p.sidePosition2='RA' GROUP BY p.id ORDER BY r ASC LIMIT 15");
  console.log("Top 15 RA by rating:");
  if (ra[0]) ra[0].values.forEach(v => console.log(" ", v[0], v[1], "r:", v[2], "g:", v[3]));

  d.close();
})();
