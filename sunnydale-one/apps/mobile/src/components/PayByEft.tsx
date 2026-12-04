import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Card, Meta } from '@/components/ui';

/**
 * How to pay by EFT, shown above the balances on the mobile Fees screen.
 *
 * Most South African families pay fees by bank transfer rather than card, and an
 * EFT costs the school nothing while a card payment gives up roughly 3% of the
 * fee. Each child is listed with their own fee account number, which is the
 * reference that makes an incoming transfer identifiable.
 */

interface Reference {
  student_id: string;
  name: string;
  account_no: string;
  balance: number | null;
  grade: string | null;
}

interface Instructions {
  published: boolean | null;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  branch_code: string | null;
  account_type: string | null;
  swift: string | null;
  instructions: string | null;
  references: Reference[];
}

const rand = (n: number) =>
  n.toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR', minimumFractionDigits: 2 });

function Row({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
        paddingVertical: 4,
      }}
    >
      <Meta>{label}</Meta>
      <Meta>{value}</Meta>
    </View>
  );
}

export function PayByEft({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Instructions | null>(null);

  useEffect(() => {
    supabase
      .rpc('parent_fee_instructions')
      .then(({ data: res }) => setData(res as Instructions));
  }, []);

  if (!data?.published) return <View>{children}</View>;

  return (
    <View style={{ gap: 12 }}>
      {children}

      <Card>
        <Meta>Paying by EFT</Meta>
        <Meta>Transfer the amount below, then send proof of payment to the office.</Meta>
        <View style={{ marginTop: 8 }}>
          <Row label="Bank" value={data.bank_name} />
          <Row label="Account name" value={data.account_name} />
          <Row label="Account number" value={data.account_number} />
          <Row label="Branch code" value={data.branch_code} />
          <Row
            label="Account type"
            value={data.account_type ? data.account_type[0].toUpperCase() + data.account_type.slice(1) : null}
          />
          <Row label="SWIFT (abroad)" value={data.swift} />
        </View>
        {data.instructions ? <Meta>{data.instructions}</Meta> : null}
      </Card>

      {data.references.length > 0 && (
        <Card>
          <Meta>{"Use your child's account number as the reference"}</Meta>
          {data.references.map((r) => (
            <View
              key={r.student_id}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                borderWidth: 1,
                borderColor: '#c8d3df',
                padding: 8,
              }}
            >
              <View>
                <Meta>{r.name}</Meta>
                {r.grade ? <Meta>Class {r.grade}</Meta> : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Meta>{r.account_no}</Meta>
                {r.balance != null ? <Meta>{rand(r.balance)} due</Meta> : null}
              </View>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}