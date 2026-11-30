# The site is plain HTML/CSS/JS: there is nothing to build, nginx only has to serve the files.
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY public /usr/share/nginx/html

EXPOSE 80
# the start command (nginx in the foreground) comes from the base image
