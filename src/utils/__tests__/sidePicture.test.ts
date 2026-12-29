import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { SidePicture, cleanPictureSize, cleanPictureTall, linesBeside } from '../../components/shared/sidePicture';

const schema = getSchema([StarterKit, SidePicture]);
const text = (s: string, bold = false) => schema.text(s, bold ? [schema.marks.bold.create()] : []);
const para = (s = '', bold = false) => schema.nodes.paragraph.create(null, s ? text(s, bold) : undefined);
const list = schema.nodes.bulletList.create(null, schema.nodes.listItem.create(null, para('Never respond with anger.')));
const heading = schema.nodes.heading.create({ level: 3 }, text('Listen first'));

/** intro, bold title, its points, empty line, heading, two lines, next title */
const page = schema.nodes.doc.create(null, [para('An introduction.'), para('Technique: Stay Calm', true), list, para(), heading, para('One line.'), para('Another line.'), para('Next part:')]);

describe('picture beside the text', () => {
  it('takes the title with its points, from the title or from a point', () => {
    expect(linesBeside(page, 2, 2, false)).toEqual([1, 2]);
    expect(linesBeside(page, 1, 1, false)).toEqual([1, 2]);
  });

  it('takes the writing above when the cursor is on the empty line under it', () => {
    expect(linesBeside(page, 3, 3, false)).toEqual([1, 2]);
  });

  it('takes a heading with the lines under it, up to the next title', () => {
    expect(linesBeside(page, 4, 4, false)).toEqual([4, 6]);
  });

  it('takes just the line otherwise, or exactly what was selected', () => {
    expect(linesBeside(page, 0, 0, false)).toEqual([0, 0]);
    expect(linesBeside(page, 0, 2, true)).toEqual([0, 2]);
  });

  it('keeps the picture width within reason', () => {
    expect(cleanPictureSize('45')).toBe(45);
    expect(cleanPictureSize(5)).toBe(15);
    expect(cleanPictureSize(99)).toBe(70);
    expect(cleanPictureSize('abc')).toBe(38);
    expect(cleanPictureTall(0)).toBe(0);
    expect(cleanPictureTall('260')).toBe(260);
    expect(cleanPictureTall(5000)).toBe(900);
  });
});
