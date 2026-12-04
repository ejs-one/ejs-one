import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Card, Empty, Heading, Meta, Screen } from '@/components/ui';
import { PayByEft } from '@/components/PayByEft';

/**
 * What each of a parent's children owes, from the school fee ledger.
 *
 * The balances live on `learner_balances`, which parents cannot read directly.
 * `parent_fee_balances()` is a security-definer function that returns only the
 * caller's own children, so the app asks the database rather than pulling
 * every balance and filtering on the phone.
 */

interface FeeBalance {
  student_id: string;
  full_name: string;
  class_name: string | null;
  total_owing: number;
  total_paid: number;
  balance: number;
  as_of_date: string;
}

const money = (n: number) =>
  n.toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR', minimumFractionDigits: 2 });

export default function FeesScreen() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<FeeBalance[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    supabase
      .rpc('parent_fee_balances')
      .then(({ data }) => {
        setRows((data as FeeBalance[]) ?? []);
        setLoading(false);
      });
  }, [profile]);

  const totalBalance = rows.reduce((a, r) => a + r.balance, 0);

  return (
    <Screen>
      <Heading>School fees</Heading>

      <PayByEft>
      {loading ? (
          <Card>
            <Meta>Loading…</Meta>
          </Card>
        ) : rows.length === 0 ? (
          <Card>
            <Empty message="No fee balances for your children yet. The school office updates these from the fee ledger." />
          </Card>
        ) : (
          <>
            <Card>
              <Meta>Total balance</Meta>
              <Text style={{ fontSize: 22, fontWeight: '700', color: totalBalance > 0 ? '#b91c1c' : '#15803d' }}>
                {money(totalBalance)}
              </Text>
            </Card>

            {rows.map((r) => (
              <Card key={r.student_id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: '#0f1729' }}>{r.full_name}</Text>
                    <Meta>
                      {r.class_name ? `Class ${r.class_name}` : 'No class'}
                      {' · '}Updated {new Date(r.as_of_date).toLocaleDateString()}
                    </Meta>
                  </View>
                  <Text style={{ fontSize: 18, fontWeight: '700', color: r.balance > 0 ? '#b91c1c' : '#15803d' }}>
                    {money(r.balance)}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 16, borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 8 }}>
                  <Text style={{ fontSize: 13, color: '#334155' }}>
                    Owing {money(r.total_owing)}
                  </Text>
                  <Text style={{ fontSize: 13, color: '#334155' }}>
                    Paid {money(r.total_paid)}
                  </Text>
                </View>
              </Card>
            ))}

            <Meta>Balances come from the school fee ledger. If you believe a balance is wrong, message the office.</Meta>
          </>
      )}
      </PayByEft>
    </Screen>
  );
}
