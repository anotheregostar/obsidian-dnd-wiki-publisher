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
