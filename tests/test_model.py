"""Synthetic model, no network or production data."""
import unittest
from decimal import Decimal as D
from copy import deepcopy

class Model:
    def __init__(self):
        self.master = 50
        self.branch = -10
        self.ledger_qty = -10
        self.sales = {1: {'qty': 1, 'conv': 1, 'cost': D('0'), 'paid': D('15000')}}
        self.journals = []
        self.note_qty = 7
        self.note_protected = False
        self.applied = False
    def journal(self, a, b, v):
        self.journals.append({a:v, b:-v})
    def apply(self, fail=False):
        if self.applied: raise ValueError('duplicate')
        before = deepcopy(self.__dict__)
        try:
            missing = self.master-self.branch
            self.branch += missing; self.ledger_qty += missing
            self.journal('inventory','opening_equity', D(missing)*D('500'))
            s = self.sales[1]; old = s['qty']*s['conv']*s['cost']
            delta = s['qty']*(12-s['conv']); new = s['qty']*12*D('600')
            self.master -= delta; self.branch -= delta; self.ledger_qty -= delta
            s.update(conv=12,cost=D('600'))
            self.journal('cogs','inventory',new-old)
            self.journal('inventory','opening_equity',D('3500'))
            self.note_protected = True
            if fail: raise RuntimeError('injected failure')
            self.applied=True
        except Exception:
            self.__dict__.clear(); self.__dict__.update(before); raise
    def void_opening(self):
        if self.note_protected: raise ValueError('opening locked')
        self.note_qty=0

class Tests(unittest.TestCase):
    def test_quantities_and_value(self):
        m=Model(); m.apply(); self.assertEqual((m.master,m.branch,m.ledger_qty),(39,39,39)); self.assertEqual(m.note_qty,7)
        self.assertEqual(m.sales[1]['paid'],D('15000')); self.assertEqual(m.sales[1]['qty']*m.sales[1]['conv']*m.sales[1]['cost'],D('7200'))
        self.assertTrue(all(sum(j.values())==0 for j in m.journals))
    def test_duplicate(self):
        m=Model(); m.apply(); before=deepcopy(m.__dict__)
        with self.assertRaises(ValueError): m.apply()
        self.assertEqual(m.__dict__,before)
    def test_rollback(self):
        m=Model(); before=deepcopy(m.__dict__)
        with self.assertRaises(RuntimeError): m.apply(fail=True)
        self.assertEqual(m.__dict__,before)
    def test_opening_protection(self):
        m=Model(); m.apply()
        with self.assertRaises(ValueError): m.void_opening()
        self.assertEqual(m.note_qty,7)
    def test_counts_and_overlap(self):
        packs=set(range(1,10)); zero=set(range(1,6))|set(range(10,59)); self.assertEqual(len(zero),54); self.assertEqual(len(packs|zero),58)
        self.assertEqual(sum(x-1 for x in (12,11,10,10,16,10,16,6,6)),88)
        self.assertEqual(15+7+19+2,43)

if __name__=='__main__': unittest.main(verbosity=2)
