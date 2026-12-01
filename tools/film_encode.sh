#!/bin/zsh
# Encodes tools/film/f_*.jpg (30 fps, 1920x1080) and tools/film_audio.wav into ASCENT_film.mp4: 2.39:1 letterbox,
# three chapters with dips to black between them, a fade up at the start and a long fade out at the end.
set -e
cd "${0:A:h}/.."
LB="crop=1920:804:0:138,pad=1920:1080:0:138:black"
ffmpeg -hide_banner -loglevel error -y -framerate 30 -start_number 0 -i tools/film/f_%05d.jpg -i tools/film_audio.wav \
  -filter_complex "\
[0:v]split=3[a][b][c];\
[a]trim=start_frame=0:end_frame=990,setpts=PTS-STARTPTS,$LB,fade=t=in:st=0:d=1.4,fade=t=out:st=32.6:d=0.4[v1];\
[b]trim=start_frame=990:end_frame=1530,setpts=PTS-STARTPTS,$LB,fade=t=in:st=0:d=0.45,fade=t=out:st=17.6:d=0.4[v2];\
[c]trim=start_frame=1530:end_frame=1905,setpts=PTS-STARTPTS,$LB,fade=t=in:st=0:d=0.45,fade=t=out:st=9.5:d=3.0[v3];\
[v1][v2][v3]concat=n=3:v=1:a=0,format=yuv420p[v]" \
  -map "[v]" -map 1:a -c:v libx264 -preset slow -crf 16 -profile:v high -r 30 -c:a aac -b:a 256k -movflags +faststart \
  -shortest ASCENT_film.mp4
echo "wrote ASCENT_film.mp4"
