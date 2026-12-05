import { httpOpenPOSTRequest } from "../../httpRequestHandler";
import API from "../../endpoints";

import axios from 'axios';
jest.mock('axios');

test('Unit test for api to get OSS header details', () => {
    const requestData = [{"ministrycode":"Misc","requestnumber":"EDUC-2021-26728","filestatustransition":"general","filename":"Testconsent.docx"}]
    const responseData =[{"ministrycode":"Misc","requestnumber":"EDUC-2021-26728","filestatustransition":"general",
    "filename":"Testconsent.docx",
    "filepath":"ossfilepath",
    "authheader":"",
    "amzdate":"","uniquefilename":"8e0334d4-c6fa-4586-b9d9-5e893e8cd4cf.docx"}]
    const resp = {data: responseData};
    axios.post.mockResolvedValue(resp);
    let apiUrl = API.FOI_POST_OSS_HEADER;
      
    return httpOpenPOSTRequest(apiUrl, requestData).then(response => expect(response.data).toEqual(responseData));
  });
  
describe('getFileFromS3', () => {
  // Imported here so the module is loaded after jest.mock('axios') above.
  const { getFileFromS3 } = require('./foiOSSServices');
  const header = { filepath: 'https://s3.example/bucket/file.pdf', amzdate: 'date', authheader: 'auth' };
  let logSpy;

  beforeEach(() => {
    axios.get.mockReset();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  test('passes the response to the callback on success', async () => {
    const res = { data: 'blob', headers: {} };
    axios.get.mockResolvedValue(res);
    const done = jest.fn();

    await getFileFromS3(header, done);

    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(null, res);
  });

  test('reports an error to the callback, without throwing, when the request fails', async () => {
    axios.get.mockRejectedValue(new Error('Network Error'));
    const done = jest.fn();

    await expect(getFileFromS3(header, done)).resolves.toBeUndefined();

    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith('Error in getting files from S3');
  });

  test('reports an error to the callback, without throwing, when the response is empty', async () => {
    axios.get.mockResolvedValue(undefined);
    const done = jest.fn();

    await expect(getFileFromS3(header, done)).resolves.toBeUndefined();

    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith('Error in getting files from S3');
  });

  test('does not call the callback a second time when the callback throws', async () => {
    axios.get.mockResolvedValue({ data: 'blob', headers: {} });
    const done = jest.fn(() => {
      throw new Error('caller bug');
    });

    await expect(getFileFromS3(header, done)).rejects.toThrow('caller bug');

    expect(done).toHaveBeenCalledTimes(1);
  });
});
