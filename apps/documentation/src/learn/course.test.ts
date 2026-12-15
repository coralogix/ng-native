import { describe, expect, it } from 'vitest';
import { LESSONS, orderFiles, setupPrompt, splitSteps } from './course.ts';

describe('splitSteps', () => {
  it('splits a lesson into its introduction and a step per h2, titles as text', () => {
    const { intro, steps } = splitSteps(
      '<p>Intro</p><h2 id="a">Swap the screen&#39;s <code>styles</code></h2><p>One</p><h2>Two &amp; three</h2><p>Two</p>',
    );
    expect(intro).toBe('<p>Intro</p>');
    expect(steps).toEqual([
      { title: "Swap the screen's styles", html: '<p>One</p>' },
      { title: 'Two & three', html: '<p>Two</p>' },
    ]);
  });

  it("takes a step's prompt out of its prose, and marks its task and try-it lines", () => {
    const { steps } = splitSteps(
      '<p>Intro</p><h2>One</h2><p><strong>Task:</strong> Change <code>Hello</code>.</p>\n<!-- prompt: In app.ts,\nchange Hello. -->\n<p><strong>Try it:</strong> break it.</p>',
    );
    expect(steps).toEqual([
      {
        title: 'One',
        html: '<p class="learn-task">Change <code>Hello</code>.</p>\n<p class="learn-try"><strong>Try it:</strong> break it.</p>',
        prompt: 'In app.ts, change Hello.',
      },
    ]);
  });

  it('leaves a step with no prompt without one', () => {
    expect(splitSteps('<p>Intro</p><h2>One</h2><p>One</p>').steps[0]).not.toHaveProperty('prompt');
  });
});

describe('orderFiles', () => {
  it('puts app.ts first and tests last', () => {
    expect(orderFiles({ 'app.spec.ts': '', 'habit-row.ts': '', 'app.ts': '' })).toEqual([
      'app.ts',
      'habit-row.ts',
      'app.spec.ts',
    ]);
  });
});

describe('every lesson step', () => {
  const pages = import.meta.glob<string>('./lessons/*/lesson.md', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  const lessons = LESSONS.filter((lesson) => !lesson.planned);

  it.each(lessons.map((lesson) => [lesson.slug]))(
    '%s gives each step a task, a prompt and a try-it line',
    (slug) => {
      const source = pages[`./lessons/${slug}/lesson.md`]!;
      const steps = source.split(/^## /m).slice(1);
      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) {
        const title = step.split('\n')[0];
        expect(step, title).toMatch(/^\*\*Task:\*\* /m);
        expect(step, title).toMatch(/^<!-- prompt: [^\n]+ -->$/m);
        expect(step, title).toMatch(/^\*\*Try it:\*\* /m);
      }
    },
  );
});

describe('setupPrompt', () => {
  it('starts the first step from the lesson starter, without Tailwind', () => {
    const prompt = setupPrompt('first-screen', 0);
    expect(prompt).toContain('create-expo-app@latest my-app --template @ng-native/template');
    expect(prompt).toContain('/learn/lessons/first-screen/starter into src/app');
    expect(prompt).not.toContain('tailwind');
  });

  it('starts a later step from the files the step before leaves, with Tailwind once it is in', () => {
    const prompt = setupPrompt('a-form-for-new-habits', 2);
    expect(prompt).toContain('/learn/lessons/a-form-for-new-habits/steps/2 into src/app');
    expect(prompt).toContain('@ng-native/tailwind');
  });
});
