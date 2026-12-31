# One image for both Lambda functions. The API uses the default command; the worker's command is
# leadscout.worker.handler.handler (see infra/template.yaml).
FROM public.ecr.aws/lambda/python:3.12
COPY src/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt
COPY src/leadscout ${LAMBDA_TASK_ROOT}/leadscout
COPY migrations ${LAMBDA_TASK_ROOT}/migrations
CMD ["leadscout.api.app.handler"]
