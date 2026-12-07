// データベースのテスト:空のDBに全部のマイグレーションを流して、権限・辞書・招待・削除を確かめる
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
const R = path.join(import.meta.dirname, "..", "supabase", "migrations") + "/";

test("データベース(権限・辞書・招待・アカウント削除)", { timeout: 300_000 }, async () => {
const db = new PGlite();
const U={A:'11111111-1111-1111-1111-111111111111',A2:'55555555-5555-5555-5555-555555555555',B:'22222222-2222-2222-2222-222222222222',C:'33333333-3333-3333-3333-333333333333',X:'44444444-4444-4444-4444-444444444444'};
await db.exec(`create schema auth; create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create role authenticated; create role service_role; create role anon; grant usage on schema public, auth to authenticated; grant execute on function auth.uid() to authenticated; grant execute on function auth.jwt() to authenticated;
create publication supabase_realtime; insert into auth.users values ${Object.values(U).map(u=>`('${u}')`).join(",")};`);
const files=fs.readdirSync(R).sort().filter(f=>!f.includes("push_cron"));
const as = async (uid,q,p)=>{ await db.exec(`reset role; set request.jwt.sub='${uid??""}'; set role authenticated;`); try { return (await db.query(q,p)).rows } finally { await db.exec("reset role") } };
let pass=0; const fails=[];
const ok=(name,cond,extra="")=>{ if(cond){pass++} else {fails.push(name+" "+extra)} };
const throws=async(name,fn)=>{ try{ await fn(); fails.push(name+"(エラーにならなかった)") }catch{ pass++ } };
// 本番と同じ順:管理者の家庭ができてから後半のマイグレーション
for (const f of files.filter(f=>f<"20261201080000")) await db.exec("begin;"+fs.readFileSync(R+f,"utf8")+";commit;");
const ha=(await as(U.A,"select create_household('わが家','かず') id"))[0].id;
await db.exec("select pg_sleep(0.01)");
const hb=(await as(U.B,"select create_household('辞書づくり','B') id"))[0].id;
const hc=(await as(U.C,"select create_household('Cの家','C') id"))[0].id;
const hx=(await as(U.X,"select create_household('X家','X') id"))[0].id;
for (const f of files.filter(f=>f>="20261201080000")) await db.exec("begin;"+fs.readFileSync(R+f,"utf8")+";commit;");
ok("全マイグレーション適用", true);

// --- 家族の参加と分離
const code=(await as(U.A,"select invite_code from households where id=$1",[ha]))[0].invite_code;
await as(U.A2,"select join_household($1,'家族')",[code]);
ok("家族が参加できる", (await as(U.A2,"select count(*)::int n from households"))[0].n===1);
await throws("不正な招待コードで参加できない", ()=>as(U.X,"select join_household('zzzz','X')"));
// --- 各テーブルの家庭分離
await as(U.A,"insert into items(household_id,name,cat,qty) values ($1,'醤油','season',2)",[ha]);
await as(U.A,"insert into shopping_items(household_id,name) values ($1,'牛乳')",[ha]);
await as(U.A,"insert into household_recipes(household_id,name,need) values ($1,'親子丼','{鶏肉}')",[ha]);
await as(U.A,"insert into cook_logs(household_id,recipe,amounts) values ($1,'親子丼','{\"醤油\":\"大さじ2\"}')",[ha]);
await as(U.A,"insert into barcodes(household_id,code,name,cat,unit,place) values ($1,'4901234567894','森永 焼プリン','snack','個','冷蔵庫')",[ha]);
await as(U.A,"insert into push_subscriptions(household_id,endpoint,p256dh,auth) values ($1,'https://e/1','k','a')",[ha]);
for (const t of ["items","shopping_items","household_recipes","cook_logs","barcodes","dict_entries","push_subscriptions","household_members","households"]) {
  const n=(await as(U.X,`select count(*)::int n from ${t} where ${t==="households"?"id":"household_id"}=$1`,[ha]))[0].n;
  ok(`他人は ${t} を見られない`, n===0, n);
}
ok("家族は在庫を見られる", (await as(U.A2,"select count(*)::int n from items"))[0].n===1);
ok("家族は他人のpush登録を見られない", (await as(U.A2,"select count(*)::int n from push_subscriptions"))[0].n===0);
await throws("他人の家庭に在庫を入れられない", ()=>as(U.X,"insert into items(household_id,name) values ($1,'x')",[ha]));
await throws("他人の家庭に辞書登録できない", ()=>as(U.X,"insert into dict_entries(household_id,code,name) values ($1,'4900000000001','x')",[ha]));
const upd=await as(U.X,"update items set qty=0 where household_id=$1 returning id",[ha]); ok("他人は在庫を書き換えられない", upd.length===0);
// --- 非公開スキーマ・管理用関数
for (const q of ["select * from app_private.barcode_votes","select * from app_private.dict_contributors","select * from app_private.config","select push_config()"]) await throws("直接アクセス不可: "+q, ()=>as(U.X,q));
// --- 招待制の辞書
const sa=(await as(U.A,"select dict_status() s"))[0].s;
ok("最初の家庭の作成者が管理者", sa.role==="admin", sa.role);
// --- 管理者用のまとめ
const st=(await as(U.A,"select admin_stats() s"))[0].s;
ok("管理者はまとめを見られる", st && st.households>=1 && typeof st.items_food==="number", JSON.stringify(st).slice(0,120));
ok("買い物リストを使った家庭が数えられる", (st.features30?.shopping??0)>=1, JSON.stringify(st.features30));
ok("まとめに家庭の名前・食品名は入らない", !JSON.stringify(st).includes("わが家") && !JSON.stringify(st).includes("醤油"));
await throws("管理者以外はまとめを見られない", ()=>as(U.X,"select admin_stats()"));
await db.exec(`insert into app_private.dict_contributors(user_id,is_admin) values ('${U.B}',true) on conflict (user_id) do update set is_admin=true, active=true`);
await throws("辞書の管理者でも持ち主でなければ見られない", ()=>as(U.B,"select admin_stats()"));
await db.exec(`update app_private.dict_contributors set is_admin=false where user_id='${U.B}'`);
await throws("ログインなしではまとめを見られない", ()=>as(null,"select admin_stats()"));
ok("家族(A2)は協力者ではない", (await as(U.A2,"select dict_status() s"))[0].s.role==="none");
await as(U.B,"select dict_join($1)",[sa.code]);
const sb=(await as(U.B,"select dict_status() s"))[0].s; ok("招待で協力者になる", sb.role==="contributor");
await as(U.C,"select dict_join($1)",[sb.code]); ok("協力者の招待で参加", (await as(U.C,"select dict_status() s"))[0].s.role==="contributor");
await throws("間違った招待コード", ()=>as(U.X,"select dict_join('AAAAAAAAAA')"));
const look=(u,c)=>as(u,"select name from barcode_lookup($1)",[c]).then(r=>r[0]?.name??null);
ok("家庭のアプリの登録は1家庭だけなら辞書に出ない", await look(U.X,'4901234567894')===null);
await as(U.X,"insert into barcodes(household_id,code,name,cat) values ($1,'4901234567894','森永 焼プリン','snack')",[hx]);
ok("招待されていない家庭の票は数えない", await look(U.C,'4901234567894')===null);
await as(U.B,"insert into dict_entries(household_id,code,name,cat) values ($1,'4901234567894','森永　焼ﾌﾟﾘﾝ','snack')",[hb]);
ok("管理者の家庭+協力者の辞書づくり(表記ゆれ)で出る", await look(U.X,'4901234567894')==="森永 焼プリン");
ok("辞書づくりの登録は家庭のbarcodesに入らない", (await as(U.B,"select count(*)::int n from barcodes"))[0].n===0);
await as(U.A2,"insert into dict_entries(household_id,code,name,cat) values ($1,'4900000000002','カルビー ポテトチップス','snack')",[ha]);
await as(U.A,"insert into barcodes(household_id,code,name,cat) values ($1,'4900000000002','カルビー ポテトチップス','snack')",[ha]);
ok("協力者が辞書づくりで登録した物は1人でもすぐ出る", await look(U.C,'4900000000002')==="カルビー ポテトチップス");
await as(U.A2,"delete from dict_entries where household_id=$1",[ha]);
ok("辞書づくりで消しても本体の記憶は残る", (await as(U.A,"select count(*)::int n from barcodes where code='4900000000002'"))[0].n===1);
ok("本体の置き場所はそのまま", (await as(U.A,"select place from barcodes where code='4901234567894'"))[0].place==="冷蔵庫");
await as(U.A,"insert into barcodes(household_id,code,name,cat) values ($1,'4987000000001','母の薬','d_med')",[ha]);
await as(U.B,"insert into dict_entries(household_id,code,name,kind,cat) values ($1,'4987000000001','母の薬','daily','d_med')",[hb]);
ok("薬は辞書に出ない", await look(U.C,'4987000000001')===null);
ok("ログインなしは辞書を引けない", (await as(null,"select * from barcode_lookup('4901234567894')")).length===0);
// --- 管理者用ページで辞書を直す(持ち主だけ・直すのは2段階認証のときだけ)
const aal=(a)=>db.exec(`set request.jwt.claims='${JSON.stringify(a?{aal:a}:{})}'`);
await aal("aal1");
ok("持ち主は辞書の一覧を見られる", (await as(U.A,"select * from admin_dict_list('')")).some(r=>r.code==='4901234567894'));
ok("持ち主かどうか:持ち主はtrue", (await as(U.A,"select am_i_app_owner() o"))[0].o===true);
ok("持ち主かどうか:ほかの人はfalse", (await as(U.B,"select am_i_app_owner() o"))[0].o===false && (await as(U.X,"select am_i_app_owner() o"))[0].o===false);
await throws("ログインなしでは持ち主か聞けない", ()=>as(null,"select am_i_app_owner()").then(()=>db.query("set role anon; select am_i_app_owner()")).finally(()=>db.exec("reset role")));
await throws("持ち主以外は辞書の一覧を見られない", ()=>as(U.B,"select * from admin_dict_list('')"));
await as(U.A,"insert into barcodes(household_id,code,name,cat) values ($1,'4901111111113','うちだけの品','snack')",[ha]);
ok("家庭のアプリだけの登録は一覧に出ない", !(await as(U.A,"select * from admin_dict_list('')")).some(r=>r.code==='4901111111113'));
ok("一覧を番号で探せる", (await as(U.A,"select * from admin_dict_list('490123')")).some(r=>r.code==='4901234567894'));
ok("一覧を名前で探せる", (await as(U.A,"select * from admin_dict_list('焼プリン')")).some(r=>r.code==='4901234567894'));
await throws("2段階認証なしでは直せない", ()=>as(U.A,"select admin_dict_set('4901234567894','森永 焼プリン 3個パック','food','snack','fridge','個')"));
await throws("2段階認証なしでは隠せない", ()=>as(U.A,"select admin_dict_hide('4901234567894',true)"));
await aal("aal2");
await throws("協力者は2段階認証でも直せない", ()=>as(U.B,"select admin_dict_set('4901234567894','いたずら','food','snack','fridge','個')"));
await throws("おかしな置き場所は直せない", ()=>as(U.A,"select admin_dict_set('4901234567894','森永 焼プリン','food','snack','moon','個')"));
await as(U.A,"select admin_dict_set('4901234567894','森永 焼プリン 3個パック','food','snack','fridge','個')");
ok("直した名前が辞書に出る", await look(U.C,'4901234567894')==="森永 焼プリン 3個パック");
ok("自分の家庭の登録は、直しても自分には自分の名前", await look(U.X,'4901234567894')==="森永 焼プリン");
ok("一覧では「直した」になる", (await as(U.A,"select reason from admin_dict_list('4901234567894')"))[0]?.reason==="edited");
await as(U.A,"select admin_dict_hide('4901234567894',true)");
ok("隠すと辞書に出ない", await look(U.C,'4901234567894')===null);
ok("隠した物も一覧には出る", (await as(U.A,"select reason from admin_dict_list('4901234567894')"))[0]?.reason==="hidden");
const dlistBefore=(await as(U.A,"select dict_status() s"))[0].s.listed;
const dlog=await as(U.A,"select * from admin_dict_log(10)");
ok("履歴が残る(新しい順)", dlog.length===2 && dlog[0].action==="hide" && dlog[1].action==="edit", JSON.stringify(dlog.map(x=>x.action)));
await as(U.A,"select admin_dict_undo($1)",[dlog[0].id]);
ok("1つ前に戻すと、直した名前で出る", await look(U.C,'4901234567894')==="森永 焼プリン 3個パック");
ok("隠すと載った件数が減る", (await as(U.A,"select dict_status() s"))[0].s.listed===dlistBefore+1, dlistBefore);
await as(U.A,"select admin_dict_clear('4901234567894')");
ok("直した内容を消すと協力者の登録に戻る", await look(U.C,'4901234567894')==="森永 焼プリン");
ok("戻した操作も履歴に残る", (await as(U.A,"select action from admin_dict_log(10)")).map(x=>x.action).join(",")==="clear,undo,hide,edit");
await as(U.A,"select admin_dict_hide('4901234567894',true)"); await as(U.A,"select admin_dict_hide('4901234567894',false)");
ok("隠しただけなら、やめると元どおり", await look(U.C,'4901234567894')==="森永 焼プリン" && (await db.query("select count(*)::int n from app_private.dict_overrides")).rows[0].n===0);
const ctb=await as(U.A,"select * from admin_contributors()");
ok("協力者の一覧を見られる", ctb.length===3 && ctb.some(x=>x.user_id===U.B && x.dict_count>=1), JSON.stringify(ctb.map(x=>[x.name,x.dict_count])));
await throws("持ち主以外は協力者の一覧を見られない", ()=>as(U.B,"select * from admin_contributors()"));
await as(U.A,"select admin_contributor_set($1,false)",[U.B]);
ok("協力者を止めると、その人の辞書づくり登録は外れる", await look(U.C,'4901234567894')===null);
await as(U.A,"select admin_contributor_set($1,true)",[U.B]);
ok("再開すると戻る", await look(U.C,'4901234567894')==="森永 焼プリン");
// --- 辞書の名前は最初に登録した協力者のもの・「直してほしい」の知らせ
await as(U.B,"insert into dict_entries(household_id,code,name,cat) values ($1,'4902222222226','ビーの名前','snack')",[hb]);
await db.exec("update app_private.barcode_votes set created_at=now()-interval '1 hour' where code='4902222222226'");
await as(U.C,"insert into dict_entries(household_id,code,name,cat) values ($1,'4902222222226','シーの名前','snack')",[hc]);
ok("あとから別の協力者が登録しても、辞書の名前は最初の人のまま", await look(U.X,'4902222222226')==="ビーの名前");
ok("あとから登録した人の家庭には自分の名前", await look(U.C,'4902222222226')==="シーの名前");
const le=(await as(U.C,"select * from dict_listed_entry('4902222222226')"))[0];
ok("辞書づくり用:辞書に載っている中身を返す", le?.name==="ビーの名前" && le?.reason==="dict", JSON.stringify(le));
ok("辞書づくり用:載っていない番号は空", (await as(U.C,"select * from dict_listed_entry('4909999999990')")).length===0);
await as(U.C,"select dict_report('4902222222226','ビー 正しい名前 100g','パッケージの表記と違う')");
await as(U.C,"select dict_report('4902222222226','ビー 正しい名前 120g',null)");
await throws("協力者でない人は知らせを送れない", ()=>as(U.X,"select dict_report('4902222222226','いたずら',null)"));
await throws("辞書に載っていない物は知らせられない", ()=>as(U.C,"select dict_report('4909999999990','なにか',null)"));
await throws("名前が空の知らせは送れない", ()=>as(U.C,"select dict_report('4902222222226','  ',null)"));
const rps=await as(U.A,"select * from admin_reports('open')");
ok("管理者は知らせを見られる(同じ人の送り直しは1件)", rps.length===1 && rps[0].suggest==="ビー 正しい名前 120g" && rps[0].shown_name==="ビーの名前" && rps[0].reporter_name!=="", JSON.stringify(rps));
await throws("管理者以外は知らせを見られない", ()=>as(U.B,"select * from admin_reports('open')"));
ok("管理者のまとめに未対応の件数", (await as(U.A,"select admin_stats() s"))[0].s.reports_open===1);
await aal("aal1");
await throws("2段階認証なしでは知らせから直せない", ()=>as(U.A,"select admin_report_resolve($1,true,null)",[rps[0].id]));
await aal("aal2");
await as(U.A,"select admin_report_resolve($1,true,null)",[rps[0].id]);
ok("知らせから直すと辞書の名前が変わる", await look(U.X,'4902222222226')==="ビー 正しい名前 120g");
ok("直した知らせは対応済みになる", (await as(U.A,"select status from admin_reports(null,$1)",[rps[0].id]))[0].status==="done" && (await as(U.A,"select admin_stats() s"))[0].s.reports_open===0);
ok("知らせから直した分も管理者の履歴に残る", (await as(U.A,"select code,action from admin_dict_log(5)"))[0].code==="4902222222226");
await throws("対応済みの知らせはもう一度は直せない", ()=>as(U.A,"select admin_report_resolve($1,true,null)",[rps[0].id]));
await as(U.C,"select dict_report('4902222222226','もっと別の名前',null)");
const r2=(await as(U.A,"select * from admin_reports('open')"))[0];
await as(U.A,"select admin_report_resolve($1,false,null)",[r2.id]);
const cleanup=async()=>{ await as(U.A,"select admin_dict_clear('4902222222226')"); await as(U.B,"delete from dict_entries where code='4902222222226'"); await as(U.C,"delete from dict_entries where code='4902222222226'"); };
ok("「このままにする」は名前を変えない", await look(U.X,'4902222222226')==="ビー 正しい名前 120g" && (await as(U.A,"select status from admin_reports(null,$1)",[r2.id]))[0].status==="dismissed");
await cleanup();
await aal(null);
await throws("協力者は管理できない", ()=>as(U.B,"select dict_set_active($1,false)",[U.C]));
ok("協力者は一覧を見られない", (await as(U.B,"select * from dict_contributors()")).length===0);
ok("管理者は一覧を見られる", (await as(U.A,"select * from dict_contributors()")).length===3);
const listed=(await as(U.A,"select dict_status() s"))[0].s.listed; ok("載った件数", listed===1, listed);
await as(U.A,"select dict_set_active($1,false,true)",[U.B]);
ok("止めると招待した人も止まる", (await as(U.C,"select dict_status() s"))[0].s.role==="stopped");
ok("止めた人の票は消える", await look(U.C,'4901234567894')===null);
ok("自分の家庭の登録は自分にはすぐ出る(協力者でなくても)", await look(U.X,'4901234567894')==="森永 焼プリン");
await as(U.X,"insert into barcodes(household_id,code,name,cat) values ($1,'4909999999997','X家の手作りジャム','season')",[hx]);
ok("自分の家庭だけの登録は、ほかの人には出ない", await look(U.A,'4909999999997')===null && await look(U.X,'4909999999997')==="X家の手作りジャム");
await as(U.A,"select dict_set_active($1,true)",[U.B]);
ok("戻せる", await look(U.X,'4901234567894')==="森永 焼プリン");
// --- カテゴリ
const cats=(await as(U.A,"select categories from households where id=$1",[ha]))[0].categories.map(c=>c.id);
ok("新しい家庭に飲み物カテゴリ", cats.includes("drink") && cats.includes("snack"));
// --- 箱買い(入数)
await as(U.A2,"insert into items(household_id,name,cat,qty,unit,pack_size,pack_unit,low_qty,kind,type) values ($1,'カイロ','d_other',60,'個',30,'箱',5,'daily','none')",[ha]);
const kairo=(await as(U.A2,"select qty,pack_size,pack_unit,low_qty from items where name='カイロ'"))[0];
ok("入数を保存できる", kairo.pack_size===30 && kairo.pack_unit==="箱" && Number(kairo.low_qty)===5, JSON.stringify(kairo));
await throws("入数は2以上", ()=>as(U.A2,"insert into items(household_id,name,pack_size) values ($1,'x',1)",[ha]));
await as(U.A2,"insert into barcodes(household_id,code,name,cat,unit,pack_size,pack_unit) values ($1,'4900000000555','桐灰 はるカイロ 30個入','d_other','個',30,'箱')",[ha]);
await as(U.B,"insert into dict_entries(household_id,code,name,kind,cat,unit,pack_size,pack_unit) values ($1,'4900000000555','桐灰　はるカイロ 30個入','daily','d_other','個',30,'箱')",[hb]);
const kl=(await as(U.X,"select * from barcode_lookup('4900000000555')"))[0];
ok("辞書が入数も返す", kl?.pack_size===30 && kl?.pack_unit==="箱", JSON.stringify(kl));
// --- 商品情報APIの保存(サーバー専用)
await throws("利用者はAPIの保存データを読めない", ()=>as(U.A,"select * from jan_cache_get('4901085141434')"));
await throws("利用者はAPIの保存データを書けない", ()=>as(U.A,"select jan_cache_put('4901085141434',true,'x','x','x','x')"));
await db.exec("reset role; set role service_role;");
try {
  await db.query("select jan_cache_put('4901085141434',true,'カルビー ポテトチップス うすしお','ポテトチップス うすしお','カルビー','菓子')");
  const jc=(await db.query("select * from jan_cache_get('4901085141434')")).rows[0];
  ok("サーバーは保存データを使える", jc?.display_name==="カルビー ポテトチップス うすしお", JSON.stringify(jc));
  let okCount=0; for (let i=0;i<4;i++){ if((await db.query(`select jan_rate_ok('${U.A}',3) ok`)).rows[0].ok) okCount++; }
  ok("1分の回数制限", okCount===3, okCount);
  const cl=async(f)=>(await db.query(`select * from jan_selftest_claim(${f})`)).rows[0];
  ok("接続確認:初回はAPIに問い合わせる", (await cl(false)).check_now===true);
  await db.query("select jan_selftest_put(true,'テスト商品')");
  const c2=await cl(false);
  ok("接続確認:30分以内は前の結果を使う", c2.check_now===false && c2.ok===true && c2.info==="テスト商品", JSON.stringify(c2));
  ok("接続確認:更新ボタンでも1分以内は前の結果", (await cl(true)).check_now===false);
  await db.exec("reset role; update app_private.jan_selftest set checked_at=now()-interval '2 minutes'; set role service_role;");
  ok("接続確認:更新ボタンは1分すぎたら問い合わせる", (await cl(true)).check_now===true);
  await db.exec("reset role; update app_private.jan_selftest set checked_at=now()-interval '10 minutes'; set role service_role;");
  ok("接続確認:ふつうは10分前の結果を使う", (await cl(false)).check_now===false);
  await db.exec("reset role; update app_private.jan_selftest set checked_at=now()-interval '31 minutes'; set role service_role;");
  ok("接続確認:30分すぎたら問い合わせる", (await cl(false)).check_now===true);
} finally { await db.exec("reset role"); }
await throws("利用者は接続確認の記録を使えない", ()=>as(U.A,"select * from jan_selftest_claim(true)"));
// --- 家庭を消すと全部消える
await db.exec(`delete from households where id='${hb}'`);
ok("家庭削除で辞書づくりの登録と票も消える", (await db.query(`select count(*)::int n from app_private.barcode_votes where household_id='${hb}'`)).rows[0].n===0);
// --- アカウント削除
// 家族がいる家庭:Aが抜けるとA2が作成者になり、在庫は残る
const beforeItems=(await as(U.A2,"select count(*)::int n from items"))[0].n;
await as(U.A,"select delete_my_account()");
ok("Aのログイン情報が消える", (await db.query(`select count(*)::int n from auth.users where id='${U.A}'`)).rows[0].n===0);
ok("家族の家庭と在庫は残る", (await as(U.A2,"select count(*)::int n from items"))[0].n===beforeItems && beforeItems>0);
ok("家族が作成者を引き継ぐ", (await as(U.A2,"select role from household_members where user_id=$1",[U.A2]))[0].role==="owner");
ok("Aの通知登録が消える", (await db.query(`select count(*)::int n from push_subscriptions where user_id='${U.A}'`)).rows[0].n===0);
ok("在庫の作成者は空になるだけ", (await db.query(`select count(*)::int n from items where created_by is null`)).rows[0].n>=1);
// 1人だけの家庭:家庭ごと消える
await as(U.C,"insert into dict_entries(household_id,code,name,cat) values ($1,'4900000000077','テスト','snack')",[hc]);
await as(U.C,"select delete_my_account()");
ok("1人の家庭は家庭ごと消える", (await db.query(`select count(*)::int n from households where id='${hc}'`)).rows[0].n===0);
ok("その家庭の辞書の票も消える", (await db.query(`select count(*)::int n from app_private.barcode_votes where household_id='${hc}'`)).rows[0].n===0);
ok("協力者の情報も消える", (await db.query(`select count(*)::int n from app_private.dict_contributors where user_id='${U.C}'`)).rows[0].n===0);
ok("他人(X)は影響なし", (await as(U.X,"select count(*)::int n from households"))[0].n===1);
await throws("ログインなしでは削除できない", ()=>as(null,"select delete_my_account()"));
console.log(`データベース: 合格 ${pass} / ${pass+fails.length}`);
assert.deepEqual(fails, []);
});
