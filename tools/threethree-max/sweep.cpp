// Try a finish from every feasible opening listed by openings.py, then refine the best.
#define EVOLVE_LIBRARY
#include "evolve.cpp"
struct Candidate {
    State start;
    Order bestOrder;
    int id,score;
};
int main(int argc,char**argv){
    if(argc<7)return 2;
    ifstream graph(argv[1]);cin.rdbuf(graph.rdbuf());load();setPolicy(argv[2]);
    ifstream openings(argv[3]);int total;openings>>total;
    rng.seed(stoul(argv[4]));dest=argv[5];incumbent=1963;
    vector<Order> seeds;
    for(int arg=6;arg<argc;arg++){
        ifstream f(argv[arg]);Order seq;Mask used;int k;
        while(f>>k)if(k>=0&&(typ[k]==81||typ[k]==83||(typ[k]>=200&&typ[k]!=222))&&!used.has(k)){seq.push_back(k);used.set(k);}
        for(int i=0;i<n;i++)if(!used.has(i)&&(typ[i]==81||typ[i]==83||(typ[i]>=200&&typ[i]!=222)))seq.push_back(i);
        seeds.push_back(seq);
    }
    vector<Candidate> variants;int top=-1;
    for(int i=0;i<total;i++){
        State state;for(auto&w:state.done.a)openings>>w;
        state.front=start;
        for(int k=0;k<n;k++)if(state.done.has(k))state.front.add(nb[k]);
        for(int w=0;w<3;w++)state.front.a[w]&=~state.done.a[w];
        collect(state);Candidate c{state,{},i,-100000};
        for(const auto& seq:seeds){int value=evaluate(seq,false,&c.start).value;if(value>c.score){c.score=value;c.bestOrder=seq;}}
        variants.push_back(c);
    }
    int stages[]={1800,12000,80000,650000};
    int keep[]={120,36,8,1};
    for(int stage=0;stage<4;stage++){
        for(auto&v:variants){
            Order current=v.bestOrder;int score=v.score;
            for(int j=0;j<stages[stage];j++){
                if(j%3500==0){current=v.bestOrder;score=v.score;}
                Order c=current;mutate(c);if(pick(8)==0)mutate(c);
                int value=evaluate(c,false,&v.start).value;
                if(value>=v.score){v.score=value;v.bestOrder=c;}
                if(value>=score||(value>=score-65 && uniform_real_distribution<double>(0,1)(rng)<exp((value-score)/(1.+14.*(1-(j%3500)/3500.))))){score=value;current.swap(c);}
            }
            if(v.score>incumbent){
                incumbent=v.score;auto best=evaluate(v.bestOrder,true,&v.start);
                ofstream f(dest);f<<"{\"score\":"<<v.score<<",\"policy\":\""<<policy<<"\",\"opening\":"<<v.id<<",\"gates\":[";
                for(int i=0;i<(int)best.path.size();i++)f<<(i?",":"")<<best.path[i];f<<"]}\n";
                cerr<<"witness "<<v.score<<" prep "<<v.id<<"\n";
            }
        }
        sort(variants.begin(),variants.end(),[](const Candidate&a,const Candidate&b){return a.score>b.score;});
        top=variants.front().score;cerr<<"stage "<<stage<<" tested "<<variants.size()<<" best "<<top<<"\n";
        variants.resize(min((int)variants.size(),keep[stage]));
    }
    return 0;
}
