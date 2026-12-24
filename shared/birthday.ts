/** File names refer to media in the server's private photos directory. */
export interface BirthdayFrame {
  caption: string;
  text: string;
  photo: string;
}

export interface BirthdayContent {
  music: string;
  reasons: string[];
  gallery: BirthdayFrame[];
  gifts: {
    lockFinal: boolean;
    memories: BirthdayFrame[];
    message: string;
    recording: string;
    secret: string;
  };
  eggs: { title: string; text: string }[];
}

export interface BirthdayLetter {
  salutation: string;
  paragraphs: string[];
  signature: string;
  ready: boolean;
}
