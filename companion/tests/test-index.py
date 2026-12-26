"""Privacy and section-level invariants of the post-render projection."""
import importlib.util, tempfile, pathlib, json, unittest
SCRIPT=pathlib.Path(__file__).resolve().parents[2]/'scripts'/'build-companion-index.py'
spec=importlib.util.spec_from_file_location('index',SCRIPT);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class IndexTests(unittest.TestCase):
 def test_only_reading_body_and_approved_fields(self):
  route={'slug':'n-'+'1'*24,'title':'Hero','kind':'player','campaign':'Waterdeep'}
  html='<main><nav>SIDEBAR_CANARY</nav><div class="reader-content"><aside class="wiki-infobox"><div class="native-info-row"><span>Player</span><div>PERSONAL_CANARY</div></div><div class="native-info-row"><span>Level</span><div>5</div></div></aside><h2 id="read-section-1">Overview</h2><p>Recorded fact</p><div data-visibility="hidden">HIDDEN_CANARY</div><section class="dm-only">DM_CANARY</section><h2 id="read-section-2">DM-only notes</h2><p>DM_HEADING_CANARY</p><h3 id="read-section-3">Nested</h3><p>DM_NESTED_CANARY</p><h2 id="read-section-4">History</h2><p>Known history</p></div></main>'
  d=m.page_record(route,html);s=json.dumps(d)
  self.assertEqual(d['fields'],{'Level':'5'})
  for x in ('SIDEBAR_CANARY','PERSONAL_CANARY','HIDDEN_CANARY','DM_CANARY','DM_HEADING_CANARY','DM_NESTED_CANARY'):self.assertNotIn(x,s)
  self.assertIn('Known history',s);self.assertIn('read-section-4',s)
 def test_pc_timeline_uses_exact_visible_scene_rows_without_nested_duplicates(self):
  route={'slug':'n-'+'1'*24,'title':'Hero','kind':'player','campaign':'Waterdeep'}
  allowed='n-'+'2'*24;forbidden='n-'+'3'*24
  html=('<div class="reader-content"><h2 id="read-section-1">Timeline Summary</h2>'
   '<div class="session-entry-list"><details class="pc-session-group"><summary>2026-11-21 · Chapter</summary>'
   '<div class="session-entry-list"><details class="session-entry pc-timeline-scene"><summary><span class="session-entry-title">Visible scene</span><span class="pc-relationship-status">Discovery</span></summary>'
   '<div class="session-entry-inner"><p>Recorded activity <a href="'+allowed+'.html">Public</a></p><div class="dm-only">SECRET_CANARY</div><details class="pc-scene-details"><summary>Details</summary><div><strong>Location:</strong> <a href="'+forbidden+'.html">Unavailable</a></div></details></div></details>'
   '<details class="session-entry pc-timeline-scene" data-audience="dm"><summary><span class="session-entry-title">DM_CANARY</span></summary></details></div></details></div></div>')
  d=m.page_record(route,html,allowed_ids={allowed});rs=d['renderers']
  self.assertEqual(len(rs),1);self.assertEqual(rs[0]['anchor'],'read-section-1')
  self.assertEqual(len(rs[0]['records']),1);r=rs[0]['records'][0]
  self.assertEqual(r['title'],'Visible scene');self.assertIn({'label':'Session','value':'2026-11-21'},r['fields'])
  self.assertEqual(r['links'],[{'id':allowed,'label':'Public'}])
  self.assertNotIn('SECRET_CANARY',json.dumps(rs));self.assertNotIn('DM_CANARY',json.dumps(rs))
 def test_shared_renderer_catalogue_extracts_tables_checklists_details_and_excludes_sensitive_content(self):
  route={'slug':'n-'+'4'*24,'title':'Party','kind':'partydashboard','campaign':'Waterdeep'}
  allowed='n-'+'2'*24
  html=('<div class="reader-content"><h2 id="read-section-1">Roster</h2><div class="dash-roster"><p>PLAYER_CANARY</p></div>'
   '<table><thead><tr><th>Name</th><th>Player</th><th>Level</th></tr></thead><tbody><tr><td><a href="'+allowed+'.html">Hero</a></td><td>PLAYER_CANARY</td><td>5</td></tr></tbody></table>'
   '<h2 id="read-section-2">Objective checklist</h2><ul class="quest-objective-checklist"><li class="quest-objective-open"><span>☐</span>Find the chest</li><li class="quest-objective-complete"><span>✓</span>Meet Hero</li></ul>'
   '<h2 id="read-section-3">Activity</h2><div class="session-entry-list"><details class="session-entry"><summary><span class="session-entry-title">Encounter</span></summary><div class="session-entry-inner"><p>Recorded account</p><details><summary>Details</summary><p>Additional context</p></details></div></details><details data-visibility="hidden" class="session-entry"><summary><span class="session-entry-title">HIDDEN_CANARY</span></summary></details></div>'
   '<h2 id="read-section-4">DM-only notes</h2><p>DM_CANARY</p><h2 id="read-section-5">Player Metadata</h2><p>IDENTITY_CANARY</p></div>')
  d=m.page_record(route,html,allowed_ids={allowed});v=d['views'];self.assertEqual(len(v),3)
  self.assertEqual(v[0]['format'],'table');self.assertEqual([f['label'] for f in v[0]['records'][0]['fields']],['Name','Level'])
  self.assertEqual(v[1]['format'],'checklist');self.assertEqual(len(v[1]['records']),2)
  self.assertEqual(v[1]['records'][0]['fields'][0],{'label':'Status','value':'Open'})
  self.assertEqual(len(v[2]['records']),1);self.assertIn('Additional context',json.dumps(v[2]))
  for canary in ('PLAYER_CANARY','HIDDEN_CANARY','DM_CANARY','IDENTITY_CANARY'):self.assertNotIn(canary,json.dumps(d))
 def test_private_preview_rejected_before_loading_notes(self):
  with tempfile.TemporaryDirectory() as folder:
   p=pathlib.Path(folder);(p/'version.json').write_text(json.dumps({'audience':'dm','vaultCommit':'1'*40}))
   with self.assertRaisesRegex(ValueError,'approved public-rendered'):m.build(p,'1'*40)
 def test_wrong_revision_rejected(self):
  with tempfile.TemporaryDirectory() as folder:
   p=pathlib.Path(folder);(p/'version.json').write_text(json.dumps({'audience':'public-rendered-vault','vaultCommit':'1'*40}))
   with self.assertRaisesRegex(ValueError,'Unexpected vault revision'):m.build(p,'2'*40)
 def test_script_index_never_executed(self):
  with tempfile.TemporaryDirectory() as folder:
   p=pathlib.Path(folder)/'x.js';p.write_text('globalThis.__WIKI_NAV={};alert(1);')
   with self.assertRaises(ValueError):m.js_data(p,'globalThis.__WIKI_NAV')
if __name__=='__main__':unittest.main()
