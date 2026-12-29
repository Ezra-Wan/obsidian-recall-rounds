# Rondino

Practice multiple-choice questions, revisit mistakes and review written answers in Obsidian. Open quizzes in a dialog and mark review passes beside the original text. One panel keeps quiz groups and written review groups separate.

**4.0.0-dev.1 · Development build** · Obsidian 1.7.2+ · [简体中文](README.zh-CN.md)

[Install or update](#install-or-update) · [Add notes](#start-with-your-notes) · [Quizzes](#multiple-choice) · [Written review](#written-review) · [Skins](#skins) · [Changelog](CHANGELOG.md)

> This page covers the `develop` branch. One plugin now combines Quiz Rounds and Recall Rounds. The [Recall Rounds 3.4.0 release](https://github.com/Ezra-Wan/obsidian-rondino/releases/tag/3.4.0) supports written review only.

## Install or update

Copy `main.js`, `manifest.json`, `styles.css` and `SKILL.md` from this branch into `.obsidian/plugins/xigai-mirror/` in your vault. If you built a ZIP, extract the `xigai-mirror` folder into `.obsidian/plugins/`. Reload Obsidian and enable **Rondino** under **Settings → Community plugins**.

**Upgrading from Recall Rounds or Quiz Rounds**

1. Let progress finish saving, disable the old plugins and back up their folders. **Keep the old `yiji-practice` directory.** Uninstalling it before the transfer can remove the records you want to keep.
2. Replace only the four installation files in `xigai-mirror`. Keep `data.json` and all subfolders.
3. Enable the combined version only. The first time the quiz feature loads, it copies the available groups, scope, index and progress files from `yiji-practice` in this vault into `xigai-mirror/quiz/`. It leaves the originals intact. Subsequent starts use the new directory.
4. Check your groups, saved answers, mistakes and review marks in Rondino. If the old Quiz plugin is still running, disable it and reload the combined plugin. Written review stays available if the transfer fails.

## Start with your notes

Search for `Learn` in the command palette or click the round R in the left ribbon. Use the pencil beside a group to select notes. The same note can belong to multiple groups of either type.

| Material | How to add it |
| --- | --- |
| Notes in this vault | Run **Check questions in current note**. Quizzes default to files in the top-level `题库/` folder and names ending in `.题库.md`. Add other files or folders from their context menu. For written review, press `Alt + G` to choose a group. |
| Markdown outside this vault | Choose **Import questions** in the panel. Select a file or paste Markdown, check the questions and answers, then import and add the note to a group. |
| PDFs, scans or photos | Copy the AI import prompt from the panel. Give the prompt and original material to an AI of your choice. Verify the question count and answers against the original before importing. |

Click **+** to create a group. Double-click its name to rename it. Right-click or long-press to edit or delete a group. Minimal mode in **Appearance** uses a short progress bar on desktop and counts alone on tablets.

## Multiple choice

Click the play icon beside a group. The order menu switches between sequential, random and mixed practice. The adjacent mistake book limits the question pool independently. Each combination remembers its place. The group draws exact duplicates once and lets you resolve conflicting keys by source.

- Click an option or use the keyboard. A second press deselects an item in a multiple-answer question. You can change the selection while holding Space. Release to submit, then press again to advance.
- The keyboard icon offers `1234`, `QWER` and `ASDF`. The fifth key (`5`, `T` or `G`) picks option five when present and “I don’t know” otherwise. Use the pointer from option six onward.
- Use the arrows to browse. Space returns to the current question with its draft intact.
- Switch the quiz panel to mistakes to see the remaining count and the fraction of the group in the book. Click the count for a breakdown. Repeated correct answers retire a mistake. Mixed practice can bring it back later.

Write choices on separate lines starting at `A.`, followed by an answer such as `答案：AC` and an optional `解析：` explanation. Questions and options can include math and local images. Use a standalone `---` between questions. Put literal divider lines in fenced code.

In mixed notes, surround the quiz section with `<!-- quiz -->` and `<!-- /quiz -->`, each on its own line. Quiz detection then uses only paired sections, which written review skips. Without markers it scans the entire note.

## Written review

Start a question with a level-three heading, `Q:` or `Q：`, followed by its answer below. Adjust heading levels and prefixes in **Question matching**. Only notes assigned to review groups show checkboxes. Closing the panel hides the controls and preserves your progress.

| Action | How it works |
| --- | --- |
| Record a pass | In Reading view or Live Preview, click one of the three boxes. Click the last checked box to undo one pass. |
| Check progress | The count shows questions reviewed at least once. The desktop bar includes all three passes. The tablet ring shows first-pass progress. Click the count for a breakdown by note. |
| Review at random | Shuffle opens a question in its original note. Unseen questions come first, then questions with fewer checks. |
| Focus on favorites | Star a question and switch to favorites. Shuffle draws from the group’s starred questions, including ones with all three checks. |
| Write a note or edit an answer | In Reading view, click the note icon or right-click an answer and choose **Edit answer**. On a tablet use **…**. Saving writes to the original Markdown. |

Numbers are part of question titles. Editing answers preserves checks. Inserting a question leaves later titles intact. After a section rename, you can confirm whether to keep matching checks. Use a missing entry in its group to reconnect a moved file.

**Sync reviews for matching titles** is off by default. Enabling it gives identical titles across this vault’s review groups the lowest existing count, even if answers differ. Restoring the previous counts before confirmation also undoes new checks on those questions.

## Skins

Click the **palette** in the panel or the quiz window, or open **Appearance → Skins** in settings. Expand **Built-in skins** to browse 15 styles. Select one to apply it, or choose **Default** at the top to restore the original appearance. Your quiz progress and review marks stay in place.

Choose **Import skins** or drop one JSON or ZIP file into the picker. Each file can contain multiple groups. Importing or expanding a group leaves the current skin in place.

- A numeric suffix distinguishes duplicate group names and duplicate style names within a group. Existing entries stay intact.
- The plugin copies the styles and images into your vault. You can move or delete the original file after importing. Removing the active skin’s group restores **Default**.
- To make your own skin, start with the [minimal JSON example](DEVELOPMENT.md#皮肤导入与复测). Use appearance settings and local PNG images.

## Storage and compatibility

Back up your notes and attachments along with the following items in `.obsidian/plugins/xigai-mirror/`. Editing answers, inserting questions and writing remarks update the original Markdown.

| Data | File or folder |
| --- | --- |
| Review groups, checkmarks and favorites | `data.json` |
| Quiz groups, saved positions and mistakes | `quiz/` |
| Current skin, imported styles and images | `skins/` |

Tablet controls support swipes and long presses. Testing the combined plugin on a physical iPad is still pending.

[Development and local checks](DEVELOPMENT.md) · [AI import rules](SKILL.md) · [MIT license](LICENSE)
