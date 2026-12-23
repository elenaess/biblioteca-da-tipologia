import io
import json
import tempfile
import unittest
from pathlib import Path
from stage_r2 import inventory, read_bytes, verify_remote

class StageTest(unittest.TestCase):
    def test_inventory_unifies_and_prefers_r2(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"storage-objects.json").write_text(json.dumps([
                {"bucket_id":"library-files","name":"book.pdf","metadata":{"size":3}},
                {"bucket_id":"editorial-images","name":"a.png","metadata":{"size":2}},
            ]))
            (root/"public.books-0000.jsonl").write_text(json.dumps(
                {"source_type":"upload","file_provider":"r2","file_path":"book.pdf","file_size":3}))
            rows=inventory(root)
            self.assertEqual(len(rows),2)
            self.assertEqual(rows[1]["source"],"r2")
    def test_source_and_destination_verification(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"object"
            sha=read_bytes(io.BytesIO(b"abc"),path,3)
            self.assertEqual(path.read_bytes(),b"abc")
            with self.assertRaises(ValueError):
                read_bytes(io.BytesIO(b"abcd"),path,3)
            self.assertEqual(path.read_bytes(),b"abc")
            class S3:
                def get_object(self,**kwargs):
                    return {"Body":io.BytesIO(b"abd")}
            with self.assertRaises(ValueError):
                verify_remote(S3(),"bucket","key",sha,3)

if __name__=="__main__":
    unittest.main()
