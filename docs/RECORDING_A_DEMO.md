# Recording a demo GIF

A 15 to 30 second clip at the top of the README shows people what Solve Out Loud does before they install
anything. Good moments to show: picking a problem, a level and an interviewer, talking while drawing, the Hobbs pill
switching from listening to speaking, and the score at the end.

## On macOS

1. Start Solve Out Loud (`npm run local`), open http://127.0.0.1:5180, and make the browser window about
   1280 x 800.
2. Press **Cmd + Shift + 5**, choose **Record Selected Portion**, draw a box around the window and click
   **Record**. Click the stop button in the menu bar when you're done. The clip is saved as a `.mov` on
   your Desktop.
3. Turn it into a small GIF. With [ffmpeg](https://ffmpeg.org) (`brew install ffmpeg`):

   ```bash
   ffmpeg -i ~/Desktop/demo.mov -vf "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" docs/media/demo.gif
   ```

   Or with [gifski](https://gif.ski) for better colors (`brew install gifski`):

   ```bash
   ffmpeg -i ~/Desktop/demo.mov -vf "fps=12,scale=960:-1" /tmp/frames-%04d.png
   gifski --fps 12 --width 960 -o docs/media/demo.gif /tmp/frames-*.png
   ```

4. Keep it under about 5 MB (lower `fps` or `scale` if it's bigger), then in README.md replace the
   placeholder line under the title with:

   ```html
   <p align="center"><img src="docs/media/demo.gif" width="860" alt="Solve Out Loud: drawing a design while talking with Hobbs" /></p>
   ```

## On Linux

Record with OBS Studio or `wf-recorder`/`peek`, then use the same ffmpeg or gifski command.

Before you share it, check the recording shows nothing private (other tabs, notifications, your
scorecard repo's name).
