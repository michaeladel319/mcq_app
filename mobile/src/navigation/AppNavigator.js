import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AnswerKeyFormScreen from '../screens/AnswerKeyFormScreen';
import AnswerKeysScreen from '../screens/AnswerKeysScreen';
import CreateExamScreen from '../screens/CreateExamScreen';
import ExamWorkspaceScreen from '../screens/ExamWorkspaceScreen';
import ExportSummaryScreen from '../screens/ExportSummaryScreen';
import HomeScreen from '../screens/HomeScreen';
import ResultsScreen from '../screens/ResultsScreen';
import ScanExamScreen from '../screens/ScanExamScreen';
import StudentDetailsScreen from '../screens/StudentDetailsScreen';
import StudentReviewScreen from '../screens/StudentReviewScreen';
import StudentsListScreen from '../screens/StudentsListScreen';

const Stack = createNativeStackNavigator();

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Home"
        screenOptions={{
          headerStyle: { backgroundColor: '#0F172A' },
          headerTintColor: '#FFFFFF',
          headerTitleStyle: { fontWeight: '700' },
        }}
      >
        <Stack.Screen
          name="Home"
          component={HomeScreen}
          options={{ title: 'MCQ Exam Scanner' }}
        />
        <Stack.Screen
          name="CreateExam"
          component={CreateExamScreen}
          options={{ title: 'Create New Exam' }}
        />
        <Stack.Screen
          name="ExamWorkspace"
          component={ExamWorkspaceScreen}
          options={{ title: 'Exam Workspace' }}
        />
        <Stack.Screen
          name="AnswerKeys"
          component={AnswerKeysScreen}
          options={{ title: 'Answer Keys' }}
        />
        <Stack.Screen
          name="AnswerKeyForm"
          component={AnswerKeyFormScreen}
          options={({ route }) => ({
            title: route.params?.existingKey ? 'Edit Answer Key' : 'Create Answer Key',
          })}
        />
        <Stack.Screen
          name="ScanExam"
          component={ScanExamScreen}
          options={{ title: 'Scan Exam' }}
        />
        <Stack.Screen
          name="StudentReview"
          component={StudentReviewScreen}
          options={{ title: 'Review Student Result' }}
        />
        <Stack.Screen
          name="StudentsList"
          component={StudentsListScreen}
          options={{ title: 'Confirmed Students' }}
        />
        <Stack.Screen
          name="StudentDetails"
          component={StudentDetailsScreen}
          options={{ title: 'Student Details' }}
        />
        <Stack.Screen
          name="ExportSummary"
          component={ExportSummaryScreen}
          options={{ title: 'Exam Summary & Export' }}
        />
        <Stack.Screen
          name="Results"
          component={ResultsScreen}
          options={{ title: 'Grading Results' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
