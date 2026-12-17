// Privacy notice written for the Protection of Personal Information Act (POPIA), South Africa.
import React from 'react';
import { Text, View } from 'react-native';
import { Card, Header, Screen } from '../components/ui';
import { space, type } from '../theme';

const SECTIONS: [string, string][] = [
  ['Who is responsible', 'Study Planner is a student project (DUT, PBDV301). When you use your own or your institution\'s server, the person running that server is the responsible party under POPIA.'],
  ['What we collect', 'Only what you type in: your name and email (with an account), subjects, timetable, tasks, exams, notes, study sessions, marks and study preferences. No location, contacts, photos, advertising IDs or analytics.'],
  ['Why', 'To plan your study time, remind you of deadlines and show your progress. Your data is never sold, shared with third parties or used for advertising (purpose specification, section 13).'],
  ['Where it is kept', 'Without an account everything stays on your phone. With an account it is also stored on the Study Planner server you choose, so you can sync devices. Your sign-in token is kept in the phone\'s encrypted secure storage (Android Keystore / iOS Keychain).'],
  ['How it is protected', 'Passwords are hashed with bcrypt and never stored in plain text. The API checks every request with a signed token, limits login attempts, validates and cleans all input, and every user can only reach their own records. Admin actions are logged.'],
  ['AI features', 'The schedule generator, insights, note summaries and assistant run on your phone by default. If the server has an AI model enabled, the server sends a summary of your study data (not your email or password) to the model provider to write coaching text; nothing is kept by the app beyond the reply.'],
  ['Your rights', 'You can see all your data in the app, correct it at any time, export it as a file (Settings → Export a backup), and delete it: Settings → Delete all data removes it from your phone, and Account → Delete my account removes it from the server for good (sections 23–25).'],
  ['Consent', 'Creating an account asks for your consent first. You can withdraw it by deleting your account.'],
  ['Questions or complaints', 'Contact the person who runs your server or the project team. You may also complain to the Information Regulator (South Africa): inforeg.org.za.'],
];

export default function Privacy() {
  return (
    <Screen header={<Header title="Privacy (POPIA)" />}>
      <Text style={[type.small, { marginBottom: space.lg }]}>Last updated December 2026</Text>
      <View style={{ gap: space.sm }}>
        {SECTIONS.map(([h, b]) => (
          <Card key={h}>
            <Text style={type.h3}>{h}</Text>
            <Text style={[type.body, { marginTop: 4 }]}>{b}</Text>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
