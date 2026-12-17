import React from 'react';
import { goBack } from '../lib';
import { Button, Empty, Header, Screen } from './ui';

/** Shown when a screen is opened for a record that no longer exists. */
export function Missing() {
  return (
    <Screen header={<Header title="Not found" />}>
      <Empty icon="help-circle-outline" title="This item no longer exists" text="It may have been deleted on this phone or on another device." action={<Button title="Go back" onPress={goBack} />} />
    </Screen>
  );
}
