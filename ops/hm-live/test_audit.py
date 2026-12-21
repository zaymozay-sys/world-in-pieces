from audit import compare
import unittest

class Reconciliation(unittest.TestCase):
    def test_same(self):
        saves = {'a':(2,{'xp':1})}
        r = compare(saves,[('a',{'xp':1},True)],saves)
        self.assertEqual((r['different'],r['missing'],r['concurrent']),(0,0,0))

    def test_drift(self):
        a = {'a':(1,{'xp':1}),'b':(1,{}),'c':(2,{})}
        b = dict(a,c=(3,{}))
        r = compare(a,[('a',{'xp':2},False),('a',{},True),('d',{},True)],b)
        for k in ('concurrent','different','missing','extra','duplicates','unindexed'):
            self.assertEqual(r[k],1)
        self.assertEqual(r['fields']['xp'],1)
        self.assertEqual(r['fields']['items'],0)
