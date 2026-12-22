import io
import unittest
from hashlib import sha256
from urllib.error import HTTPError
from stage_r2_session import Cloud, order_plan

class SessionTests(unittest.TestCase):
    def test_prior_r2_files_ordered_first(self):
        items=[
            {"bucket":"profile-photos","key":"profile-photos/a","source":"supabase","name":"a","size":2},
            {"bucket":"library-files","key":"library-files/book.pdf","source":"r2","name":"book.pdf","size":3},
            {"bucket":"editorial-images","key":"editorial-images/12345678-1234-4234-8234-123456789abc.png","source":"supabase","name":"12345678-1234-4234-8234-123456789abc.png","size":2,"updated_at":"2026-12-20T12:00:00+00:00"},
        ]
        old={"books/book.pdf":{"size":3},items[2]["key"]:{"size":2,"last_modified":"2026-12-21T12:00:00Z"}}
        ordered=order_plan(items,old)
        self.assertEqual([x["read_from"] for x in ordered],["old_r2_editorial","old_r2","supabase"])
    def test_verify_existing_object(self):
        cloud=Cloud.__new__(Cloud)
        cloud.get=lambda *a:io.BytesIO(b"abc")
        self.assertTrue(cloud.present("biblioteca-migration-stage","k",3,sha256(b"abc").hexdigest()))
        with self.assertRaises(ValueError):cloud.present("biblioteca-migration-stage","k",3,sha256(b"abd").hexdigest())
        def absent(*a):raise HTTPError("https://api.cloudflare.com",404,"Not found",{},None)
        cloud.get=absent
        self.assertFalse(cloud.present("biblioteca-migration-stage","k",3,sha256(b"abc").hexdigest()))
if __name__=="__main__":unittest.main()
